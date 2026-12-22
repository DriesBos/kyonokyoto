import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkLandingImages, landingCheckImageUrl } from '../src/landing-image-check.mjs';

const env = { ANTHROPIC_API_KEY: 'key', SITE_URL: 'https://example.test' };
const source = { slug: 'museum', landing_slider: true };
const alive = async () => false;
const event = {
  image_urls: [
    'https://img.test/a.jpg',
    'https://img.test/b.jpg',
    'https://img.test/c.jpg',
    'https://img.test/d.jpg',
  ],
  image_metadata: ['a', 'b', 'c', 'd'].map((name) => ({
    url: `https://img.test/${name}.jpg`,
    width: 2000,
    height: 1200,
  })),
};

const tags = (clean, subject, busyness, score) => ({
  landing_ok: clean,
  image_subject: subject,
  image_busyness: busyness,
  image_score: score,
});

test('image check reuses stored tags and only classifies new first-three images', async () => {
  const classified = [];
  const result = await checkLandingImages(
    event,
    { slug: 'any-source' },
    {
      env,
      deadImageFn: alive,
      lookupVerdictFn: async (url) =>
        url.endsWith('a.jpg')
          ? { url, ...tags(false, 'graphic', 'busy', 2) }
          : url.endsWith('b.jpg')
            ? { url, landing_ok: true } // older pass/fail-only verdict: re-check it
            : null,
      classifyFn: async (url) => {
        classified.push(url);
        return url.endsWith('c.jpg')
          ? null
          : { clean: true, subject: 'artwork', busyness: 'calm', score: 14, reason: 'painting' };
      },
    },
  );

  assert.deepEqual(classified, ['https://img.test/b.jpg', 'https://img.test/c.jpg']);
  const { url: _url, width: _w, height: _h, ...first } = result.image_metadata[0];
  assert.deepEqual(first, { ...tags(false, 'graphic', 'busy', 2), image_confidence: null });
  assert.equal(result.image_metadata[1].image_score, 10, 'score is clamped to 1-10');
  assert.equal(result.image_metadata[1].image_subject, 'artwork');
  assert.equal(result.image_metadata[2].landing_ok, undefined);
  assert.equal(result.image_metadata[3].landing_ok, undefined, 'only the first three are checked');
});

test('image check keeps already tagged images and ignores unknown tag values', async () => {
  const tagged = {
    ...event,
    image_metadata: event.image_metadata.map((image, index) =>
      index === 0 ? { ...image, ...tags(true, 'installation', 'medium', 7) } : image,
    ),
  };
  const classified = [];
  const result = await checkLandingImages(tagged, source, {
    env,
    deadImageFn: alive,
    classifyFn: async (url) => {
      classified.push(url);
      return { clean: true, subject: 'cat', busyness: 'loud', score: 5, reason: '?' };
    },
  });
  assert.equal(classified.includes('https://img.test/a.jpg'), false);
  assert.equal(result.image_metadata[1].image_subject, null);
  assert.equal(result.image_metadata[1].image_busyness, null);
});

test('image check skips missing keys, IMAGE_CHECK=0 and failed calls', async () => {
  const never = async () => assert.fail('no call');
  assert.equal(await checkLandingImages(event, source, { env: {}, classifyFn: never }), event);
  assert.equal(
    await checkLandingImages(event, source, {
      env: { ...env, IMAGE_CHECK: '0' },
      classifyFn: never,
    }),
    event,
  );
  const failed = await checkLandingImages(event, source, {
    env,
    deadImageFn: alive,
    classifyFn: async () => {
      throw new Error('overloaded');
    },
  });
  assert.ok(failed.image_metadata.every((image) => image.landing_ok === undefined));
  // an outage is not the image's fault: nothing is counted
  assert.ok(failed.image_metadata.every((image) => image.image_check_attempts === undefined));
});

const rejected = () => Object.assign(new Error('Unable to download the file'), { status: 400 });
const verdict = { clean: true, subject: 'artwork', busyness: 'calm', score: 7, confidence: 'high' };

test('image check counts failures about the image and stops after three tries', async () => {
  const calls = [];
  const first = await checkLandingImages(event, source, {
    env,
    deadImageFn: alive,
    classifyFn: async (url, callEnv) => {
      calls.push([url, callEnv.IMAGE_CHECK_EXAMPLES]);
      throw rejected();
    },
  });
  assert.equal(calls.length, 3);
  assert.deepEqual(
    first.image_metadata.map((image) => image.image_check_attempts),
    [1, 1, 1, undefined],
  );

  // later crawls start from the stored count
  const stored = { 'https://img.test/a.jpg': 2, 'https://img.test/b.jpg': 3 };
  const lookupVerdictFn = async (url) =>
    stored[url] ? { url, image_check_attempts: stored[url] } : null;
  const classified = [];
  const deadChecked = [];
  const later = await checkLandingImages(event, source, {
    env,
    lookupVerdictFn,
    deadImageFn: async (_env, url) => {
      deadChecked.push(url);
      return false;
    },
    classifyFn: async (url) => {
      classified.push(url);
      if (url.endsWith('c.jpg')) return null;
      throw rejected();
    },
  });
  assert.deepEqual(
    later.image_metadata.map((image) => image.image_check_attempts),
    [3, 3, 1, undefined],
  );
  // b reached the limit earlier: no request of any kind for it
  assert.ok(!classified.includes('https://img.test/b.jpg'));
  assert.ok(!deadChecked.includes('https://img.test/b.jpg'));
  assert.ok(later.image_metadata.every((image) => image.landing_ok === undefined));
});

test('a rejected request is asked again without examples unless it names the judged image', async () => {
  const { classifyLandingImage } = await import('../src/landing-image-check.mjs');
  const examplesFn = async () => [{ url: 'https://img.test/example.jpg', rating: 2 }];
  const answer = {
    stop_reason: 'end_turn',
    content: [{ type: 'text', text: JSON.stringify({ ...verdict, reason: 'ok' }) }],
  };
  const apiError = (block) =>
    Object.assign(
      new Error(
        `400 {"error":{"message":"Unable to download the file.","details":{"paths":["messages.0.content.${block}"]}}}`,
      ),
      { status: 400 },
    );
  const clientFor = (failures) => {
    const sent = [];
    const client = {
      messages: {
        create: async (request) => {
          sent.push(request.messages[0].content);
          const failure = failures.shift();
          if (failure) throw failure;
          return answer;
        },
      },
    };
    return { sent, clientFn: async () => client };
  };
  // content: prompt, examples intro, example image, its rating, target intro, target image
  const targetBlock = 5;

  // a dead example image (block 2): the second request has no examples and succeeds
  const deadExample = clientFor([apiError(2)]);
  const judged = await classifyLandingImage('https://img.test/a.jpg', env, {
    clientFn: deadExample.clientFn,
    examplesFn,
  });
  assert.equal(judged.score, 7);
  assert.deepEqual(
    deadExample.sent.map((content) => content.length),
    [targetBlock + 1, 3],
  );

  // the judged image itself is the problem: no second request
  const deadTarget = clientFor([apiError(targetBlock)]);
  await assert.rejects(
    classifyLandingImage('https://img.test/a.jpg', env, {
      clientFn: deadTarget.clientFn,
      examplesFn,
    }),
    /Unable to download/,
  );
  assert.equal(deadTarget.sent.length, 1);

  // outages are never retried here (the SDK already retries those)
  const outage = clientFor([Object.assign(new Error('529 overloaded'), { status: 529 })]);
  await assert.rejects(
    classifyLandingImage('https://img.test/a.jpg', env, { clientFn: outage.clientFn, examplesFn }),
    /overloaded/,
  );
  assert.equal(outage.sent.length, 1);
});

test("image check sends the crawler's own copy when the model cannot fetch the image", async () => {
  const { classifyLandingImage, verdictContent } = await import('../src/landing-image-check.mjs');
  const inline = { media_type: 'image/jpeg', data: 'QUJD' };
  const asked = [];
  const downloads = [];
  const result = await checkLandingImages(event, source, {
    env,
    deadImageFn: alive,
    inlineImageFn: async (url) => {
      downloads.push(url);
      if (url.endsWith('b.jpg')) throw new Error('offline');
      return url.endsWith('c.jpg') ? null : inline;
    },
    classifyFn: async (url, _env, options = {}) => {
      asked.push([url, options.inlineImage ?? null]);
      if (!options.inlineImage) throw rejected();
      return { ...verdict, reason: 'ok' };
    },
  });
  // a: judged from the crawler's copy. b and c: no copy to send, so the failure is counted.
  assert.deepEqual(
    result.image_metadata.map((image) => [image.image_score, image.image_check_attempts]),
    [
      [7, undefined],
      [undefined, 1],
      [undefined, 1],
      [undefined, undefined],
    ],
  );
  assert.deepEqual(downloads, [
    'https://img.test/a.jpg',
    'https://img.test/b.jpg',
    'https://img.test/c.jpg',
  ]);
  assert.deepEqual(asked.filter(([, sent]) => sent).length, 1);

  // an outage never triggers a download
  await checkLandingImages(event, source, {
    env,
    deadImageFn: alive,
    inlineImageFn: async () => assert.fail('no download'),
    classifyFn: async () => {
      throw new Error('overloaded');
    },
  });

  // the copy replaces the URL in the request
  const content = verdictContent(env, 'https://img.test/a.jpg', [], inline);
  assert.deepEqual(content.at(-1), {
    type: 'image',
    source: { type: 'base64', media_type: 'image/jpeg', data: 'QUJD' },
  });
  const sent = [];
  await classifyLandingImage('https://img.test/a.jpg', env, {
    inlineImage: inline,
    examplesFn: async () => [],
    clientFn: async () => ({
      messages: {
        create: async (request) => {
          sent.push(request.messages[0].content.at(-1).source.type);
          return { stop_reason: 'end_turn', content: [{ type: 'text', text: '{"clean":true}' }] };
        },
      },
    }),
  });
  assert.deepEqual(sent, ['base64']);
});

test("the crawler's copy for the image check is a small JPEG", async () => {
  const { inlineCheckImage } = await import('../src/event-media.mjs');
  const steps = [];
  const sharpImpl = (bytes) => {
    const chain = {
      rotate: () => (steps.push('rotate'), chain),
      resize: (options) => (steps.push(['resize', options]), chain),
      jpeg: (options) => (steps.push(['jpeg', options]), chain),
      toBuffer: async () => Buffer.from(`jpeg:${bytes.toString()}`),
    };
    return chain;
  };
  const copy = await inlineCheckImage('https://img.test/a.png', 'bot', {}, null, {
    downloadFn: async () => ({ bytes: Buffer.from('png'), contentType: 'image/png' }),
    sharpImpl,
  });
  assert.deepEqual(copy, {
    media_type: 'image/jpeg',
    data: Buffer.from('jpeg:png').toString('base64'),
  });
  assert.deepEqual(steps[1], [
    'resize',
    { width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true },
  ]);
  assert.equal(
    await inlineCheckImage('https://img.test/a.png', 'bot', {}, null, {
      downloadFn: async () => null,
      sharpImpl,
    }),
    null,
  );
});

test('landing check sends a small CDN transform of the image', () => {
  const url = new URL(landingCheckImageUrl(env, 'https://img.test/a.jpg'));
  assert.equal(url.origin + url.pathname, 'https://example.test/.netlify/images');
  assert.equal(url.searchParams.get('url'), 'https://img.test/a.jpg');
  assert.equal(url.searchParams.get('w'), '1024');
  assert.equal(url.searchParams.get('fm'), 'jpg');
});

test('rating examples: latest three +2 and -2, cached before the image to judge', async () => {
  const { selectRatingExamples, verdictContent } = await import('../src/landing-image-check.mjs');
  const examples = selectRatingExamples({
    'https://img.test/p1.jpg': 2,
    'https://img.test/n1.jpg': -2,
    'https://img.test/p2.jpg': 2,
    'https://img.test/k.jpg': 1,
    'https://img.test/p3.jpg': 2,
    'https://img.test/p4.jpg': 2,
  });
  assert.deepEqual(
    examples.map((example) => example.url.slice(-6)),
    ['p2.jpg', 'p3.jpg', 'p4.jpg', 'n1.jpg'],
  );

  const content = verdictContent(env, 'https://img.test/target.jpg', examples);
  const cachedIndex = content.findIndex((block) => block.cache_control);
  assert.equal(content.filter((block) => block.cache_control).length, 1);
  assert.equal(content.at(-1).type, 'image');
  assert.match(content.at(-1).source.url, /target\.jpg/);
  assert.equal(cachedIndex, content.length - 3, 'cache ends right before the target');
  assert.equal(content.filter((block) => block.type === 'image').length, 5);

  const plain = verdictContent(env, 'https://img.test/target.jpg', []);
  assert.equal(plain.length, 3);
  assert.ok(plain[0].cache_control);
});

test('verdict tags include confidence', async () => {
  const { imageTagsFromVerdict } = await import('../src/landing-image-check.mjs');
  assert.deepEqual(
    imageTagsFromVerdict({
      clean: false,
      subject: 'illustration',
      busyness: 'calm',
      score: 0,
      confidence: 'low',
    }),
    {
      landing_ok: false,
      image_subject: 'illustration',
      image_busyness: 'calm',
      image_score: 1,
      image_confidence: 'low',
    },
  );
});

test('dead images are dropped from the event before tagging', async () => {
  const result = await checkLandingImages(
    { ...event, primary_image_url: 'https://img.test/a.jpg' },
    source,
    {
      env,
      deadImageFn: async (_env, url) => url.endsWith('a.jpg'),
      classifyFn: async () => ({
        clean: true,
        subject: 'artwork',
        busyness: 'calm',
        score: 7,
        confidence: 'high',
        reason: 'ok',
      }),
    },
  );
  assert.deepEqual(result.image_urls, [
    'https://img.test/b.jpg',
    'https://img.test/c.jpg',
    'https://img.test/d.jpg',
  ]);
  assert.equal(result.primary_image_url, 'https://img.test/b.jpg');
  assert.equal(result.image_metadata.length, 3);
});

test('dead image check: only 404/410 are dead, 400/403/429/5xx/network are not', async () => {
  const { isDeadImage } = await import('../src/landing-image-check.mjs');
  const status = (code) => async () => ({ status: code });
  assert.equal(await isDeadImage(env, 'x', status(404)), true);
  assert.equal(await isDeadImage(env, 'x', status(410)), true);
  assert.equal(await isDeadImage(env, 'x', status(400)), false);
  assert.equal(await isDeadImage(env, 'x', status(403)), false);
  assert.equal(await isDeadImage(env, 'x', status(429)), false);
  assert.equal(await isDeadImage(env, 'x', status(500)), false);
  assert.equal(await isDeadImage(env, 'x', status(502)), false);
  assert.equal(await isDeadImage(env, 'x', status(200)), false);
  assert.equal(
    await isDeadImage(env, 'x', async () => {
      throw new Error('offline');
    }),
    false,
  );
});

test('Yutaka Kikutake images go through the site proxy in CDN URLs', async () => {
  const { isDeadImage, cdnSourceUrl } = await import('../src/landing-image-check.mjs');
  const yutaka = 'https://www.yutakakikutakegallery.com/ykgg/wp-content/uploads/2026/10/x.jpg';
  const proxied = `/api/yutaka-image/?url=${encodeURIComponent(yutaka)}`;
  assert.equal(cdnSourceUrl(yutaka), proxied);

  const landing = new URL(landingCheckImageUrl(env, yutaka));
  assert.equal(landing.searchParams.get('url'), proxied);
  assert.equal(landing.searchParams.get('w'), '1024');

  let fetched = null;
  await isDeadImage(env, yutaka, async (url) => {
    fetched = new URL(url);
    return { status: 200 };
  });
  assert.equal(fetched.origin + fetched.pathname, 'https://example.test/.netlify/images');
  assert.equal(fetched.searchParams.get('url'), proxied);
  assert.equal(fetched.searchParams.get('w'), '64');

  const other = 'https://img.test/a.jpg';
  const outsidePrefix = 'https://www.yutakakikutakegallery.com/ykgg/other/x.jpg';
  for (const unchanged of [other, outsidePrefix]) {
    assert.equal(cdnSourceUrl(unchanged), unchanged);
    assert.equal(new URL(landingCheckImageUrl(env, unchanged)).searchParams.get('url'), unchanged);
  }
  assert.equal(cdnSourceUrl('not a url'), 'not a url');
});
