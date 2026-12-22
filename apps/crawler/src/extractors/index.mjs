import { createTempleSourceAdapters } from '../temple-sources.mjs';
import {
  buildScheduleFields,
  classifyEventTiming,
} from '../../../../packages/shared/event-schedule.mjs';
import { toDateInTimeZone, toJapanDate } from '../dates.mjs';
import { upsertRawPage } from '../db.mjs';
import { recordFetchedPage } from '../diagnostics.mjs';
import { extractArtroEvent } from './artro.mjs';
import {
  extractArtsScienceKyotoDetailUrls,
  extractArtsScienceKyotoEvent,
} from './arts-science-kyoto.mjs';
import { extractBaikenEvent } from './baiken.mjs';
import { extractChushinDetailUrls, extractChushinEvent } from './chushin.mjs';
import { extractCurationFairDetailUrls, extractCurationFairEvent } from './curation-fair.mjs';
import { extractDddDetailUrls, extractDddEvent } from './ddd.mjs';
import {
  extractFestivalProgramDetailUrls,
  extractFestivalProgramEvent,
} from './festival-program.mjs';
import {
  extractFukudaDetailUrls,
  extractFukudaEvent,
  extractFukudaListingUrlsBySchedule,
} from './fukuda.mjs';
import { extractGalerieDuMondeEvent } from './galerie-du-monde.mjs';
import {
  extractGalleryTakeTwoDetailUrls,
  extractGalleryTakeTwoEvent,
} from './gallery-take-two.mjs';
import { extractGalleryUnfoldDetailUrls } from './gallery-unfold.mjs';
import { extractGalleryYamahonDetailUrls, extractGalleryYamahonEvent } from './gallery-yamahon.mjs';
import { extractHakariEvent } from './hakari.mjs';
import {
  extractHongKongPalaceMuseumDetailUrls,
  extractHongKongPalaceMuseumEvent,
} from './hong-kong-palace-museum.mjs';
import { extractHosomiMuseumDetailUrls } from './hosomi-museum.mjs';
import { extractHosooDetailUrls, extractHosooEvent } from './hosoo.mjs';
import { extractHyogoDetailUrls, extractHyogoEvent } from './hyogo.mjs';
import { extractIGalleryOsakaEvent } from './i-gallery.mjs';
import { extractIchionEvent } from './ichion.mjs';
import {
  extractIsseyMiyakeKuraDetailUrls,
  extractIsseyMiyakeKuraEvent,
} from './issey-miyake-kura.mjs';
import { extractJpsHongKongDetailUrls } from './jps-hong-kong.mjs';
import { extractKacDetailUrls, extractKacEvent } from './kac.mjs';
import { extractKankakariEvent } from './kankakari.mjs';
import { extractKarimokuCommonsEvent } from './karimoku-commons.mjs';
import { extractKcuaDetailUrls } from './kcua.mjs';
import {
  extractKiangMalingueEvent,
  extractKiangMalingueHongKongDetailUrls,
} from './kiang-malingue.mjs';
import { extractKitanoDetailUrls, extractKitanoEvent } from './kitano.mjs';
import { extractKoenEvent, extractKoenKyotoDetailUrls } from './koen.mjs';
import { extractKuramonzenEvent } from './kuramonzen.mjs';
import { extractKusakabeEvent } from './kusakabe.mjs';
import { extractKyoceraDetailUrls, extractKyoceraEvent } from './kyocera.mjs';
import { extractKyohakuDetailUrls, extractKyohakuEvent } from './kyohaku.mjs';
import {
  extractKyotographieEvent,
  extractKyotographieFestivalSchedule,
  extractKyotophonieEvent,
} from './kyotographie.mjs';
import { extractLeicaKyotoEvent } from './leica-kyoto.mjs';
import { extractMomakDetailUrls, extractMomakEvent } from './momak.mjs';
import { extractMomatWpJsonDetailUrls, extractMomatWpJsonEvent } from './momat.mjs';
import { extractMplusDetailUrls, extractMplusEvent } from './mplus.mjs';
import { extractMtkEvent } from './mtk.mjs';
import { extractOiEvent } from './oi.mjs';
import { extractOsakaGeidaiDetailUrls } from './osaka-geidai.mjs';
import { extractOyamazakiEvent } from './oyamazaki.mjs';
import { extractParcoHallEvent } from './parco-hall.mjs';
import { extractPolaMuseumAnnexEvent } from './pola-museum-annex.mjs';
import { extractRakuMuseumDetailUrls, extractRakuMuseumEvent } from './raku-museum.mjs';
import { extractSamacEvent } from './samac.mjs';
import { extractScaiDetailUrlsFor, extractScaiEvent } from './scai.mjs';
import { extractSenOkuDetailUrls, extractSenOkuEvent } from './sen-oku.mjs';
import { extractSibasiEvent } from './sibasi.mjs';
import { extractSinSinEvent } from './sin-sin.mjs';
import { extractSokyoDetailUrls, extractSokyoEvent } from './sokyo.mjs';
import { extractStandingPineEvent } from './standing-pine.mjs';
import { extractTakaIshiiDetailUrls, extractTakaIshiiEvent } from './taka-ishii.mjs';
import { extractTenChanceryCurrentDetailUrls } from './ten-chancery.mjs';
import { extractTerminalKyotoEvent } from './terminal-kyoto.mjs';
import { extractTezukayamaEvent } from './tezukayama.mjs';
import { extractTwentyOneDetailUrls, extractTwentyOneEvent } from './twenty-one.mjs';
import { extractVillepinCurrentDetailUrls } from './villepin.mjs';
import { extractZenbiDetailUrls, extractZenbiEvent } from './zenbi.mjs';
import { fetchHtml } from '../fetch.mjs';
import { extractFirstImageEvent, extractGenericEvent } from '../generic-extractor.mjs';

const templeSourceAdapters = createTempleSourceAdapters({
  extractGenericEvent,
  buildScheduleFields,
});

const detailUrlExtractors = {
  ...templeSourceAdapters.detailUrlExtractors,
  '10-chancery-lane-gallery': extractTenChanceryCurrentDetailUrls,
  '21-21-design-sight': extractTwentyOneDetailUrls,
  'art-gallery-kitano': extractKitanoDetailUrls,
  'art-collaboration-kyoto': extractFestivalProgramDetailUrls,
  'art-rhizome-kyoto': extractFestivalProgramDetailUrls,
  'arts-science-kyoto': extractArtsScienceKyotoDetailUrls,
  'chushin-bijutsu': extractChushinDetailUrls,
  'curation-fair-kyoto': extractFestivalProgramDetailUrls,
  'curation-fair-tokyo': extractCurationFairDetailUrls,
  'dnp-foundation-for-cultural-promotion-gallery-ddd': extractDddDetailUrls,
  'fukuda-art-museum': extractFukudaDetailUrls,
  'gallery-take-two': extractGalleryTakeTwoDetailUrls,
  'gallery-yamahon': extractGalleryYamahonDetailUrls,
  'ginza-graphic-gallery': extractDddDetailUrls,
  'hong-kong-palace-museum': extractHongKongPalaceMuseumDetailUrls,
  'hosomi-museum': extractHosomiMuseumDetailUrls,
  'hosoo-gallery': extractHosooDetailUrls,
  'hyogo-prefectural-museum-of-art': extractHyogoDetailUrls,
  'issey-miyake-kyoto-kura': extractIsseyMiyakeKuraDetailUrls,
  'jps-gallery-hong-kong': extractJpsHongKongDetailUrls,
  'kiang-malingue': extractKiangMalingueHongKongDetailUrls,
  'm-plus': extractMplusDetailUrls,
  'koen-kyoto': extractKoenKyotoDetailUrls,
  'kusakabe-gallery': extractKoenKyotoDetailUrls,
  kcua: extractKcuaDetailUrls,
  'kyoto-art-center': extractKacDetailUrls,
  'kyoto-national-museum': extractKyohakuDetailUrls,
  'kyoto-city-kyocera-museum-of-art': extractKyoceraDetailUrls,
  'kyoto-experiment': extractFestivalProgramDetailUrls,
  'kyoto-modern-architecture-festival': extractFestivalProgramDetailUrls,
  'kyoto-youme-triennale': extractFestivalProgramDetailUrls,
  'ko-gei-kyoto': extractFestivalProgramDetailUrls,
  momak: extractMomakDetailUrls,
  'national-museum-of-modern-art-tokyo': extractMomatWpJsonDetailUrls,
  'osaka-geidai-whatsnew': extractOsakaGeidaiDetailUrls,
  'pola-museum-annex': extractHosomiMuseumDetailUrls,
  'raku-museum': extractRakuMuseumDetailUrls,
  'scai-the-bathhouse': extractScaiDetailUrlsFor('scai-the-bathhouse'),
  'scai-piramide': extractScaiDetailUrlsFor('scai-piramide'),
  'scai-park': extractScaiDetailUrlsFor('scai-park'),
  'sen-oku-hakukokan': extractSenOkuDetailUrls,
  'sokyo-kyoto': extractSokyoDetailUrls,
  'taka-ishii-gallery': extractTakaIshiiDetailUrls,
  villepin: extractVillepinCurrentDetailUrls,
  zenbi: extractZenbiDetailUrls,
  'gallery-unfold': extractGalleryUnfoldDetailUrls,
};

const eventExtractors = {
  ...templeSourceAdapters.eventExtractors,
  '21-21-design-sight': extractTwentyOneEvent,
  'asia-art-archive': extractFirstImageEvent,
  'art-gallery-kitano': extractKitanoEvent,
  artro: extractArtroEvent,
  'art-collaboration-kyoto': extractFestivalProgramEvent,
  'art-rhizome-kyoto': extractFestivalProgramEvent,
  'arts-science-kyoto': extractArtsScienceKyotoEvent,
  'chushin-bijutsu': extractChushinEvent,
  'curation-fair-kyoto': extractFestivalProgramEvent,
  'curation-fair-tokyo': extractCurationFairEvent,
  'dnp-foundation-for-cultural-promotion-gallery-ddd': extractDddEvent,
  'fukuda-art-museum': extractFukudaEvent,
  'gallery-baiken': extractBaikenEvent,
  'gallery-take-two': extractGalleryTakeTwoEvent,
  'gallery-yamahon': extractGalleryYamahonEvent,
  'galerie-du-monde': extractGalerieDuMondeEvent,
  'ginza-graphic-gallery': extractDddEvent,
  'hong-kong-palace-museum': extractHongKongPalaceMuseumEvent,
  'kiang-malingue': extractKiangMalingueEvent,
  'hakari-contemporary': extractHakariEvent,
  'hosoo-gallery': extractHosooEvent,
  'hyogo-prefectural-museum-of-art': extractHyogoEvent,
  'i-gallery-osaka': extractIGalleryOsakaEvent,
  'ichion-contemporary': extractIchionEvent,
  'issey-miyake-kyoto-kura': extractIsseyMiyakeKuraEvent,
  'koen-kyoto': extractKoenEvent,
  'kyoto-art-center': extractKacEvent,
  'kyoto-national-museum': extractKyohakuEvent,
  'kyoto-city-kyocera-museum-of-art': extractKyoceraEvent,
  'kyoto-experiment': extractFestivalProgramEvent,
  'kyoto-modern-architecture-festival': extractFestivalProgramEvent,
  'kyoto-youme-triennale': extractFestivalProgramEvent,
  'ko-gei-kyoto': extractFestivalProgramEvent,
  kyotographie: extractKyotographieEvent,
  kyotophonie: extractKyotophonieEvent,
  kankakari: extractKankakariEvent,
  'karimoku-commons-kyoto': extractKarimokuCommonsEvent,
  kuramonzen: extractKuramonzenEvent,
  'kusakabe-gallery': extractKusakabeEvent,
  'leica-gallery-kyoto': extractLeicaKyotoEvent,
  'm-plus': extractMplusEvent,
  'national-museum-of-modern-art-tokyo': extractMomatWpJsonEvent,
  'nakanoshima-museum-of-art-osaka': extractSamacEvent,
  'oi-art-space': extractOiEvent,
  'osaka-geidai-whatsnew': extractSamacEvent,
  'parco-hall-shinsaibashi': extractParcoHallEvent,
  'pola-museum-annex': extractPolaMuseumAnnexEvent,
  'raku-museum': extractRakuMuseumEvent,
  samac: extractSamacEvent,
  momak: extractMomakEvent,
  mtk: extractMtkEvent,
  'oyamazaki-villa-museum': extractOyamazakiEvent,
  'scai-the-bathhouse': extractScaiEvent,
  'scai-piramide': extractScaiEvent,
  'scai-park': extractScaiEvent,
  'sen-oku-hakukokan': extractSenOkuEvent,
  sibasi: extractSibasiEvent,
  'sin-sin-fine-art': extractSinSinEvent,
  'sokyo-kyoto': extractSokyoEvent,
  'standing-pine-tokyo': extractStandingPineEvent,
  'taka-ishii-gallery': extractTakaIshiiEvent,
  'tezukayama-gallery': extractTezukayamaEvent,
  'the-terminal-kyoto': extractTerminalKyotoEvent,
  zenbi: extractZenbiEvent,
};

function extractSourceSpecificDetailUrls(detailUrlExtractor, listingPages, source) {
  if (!detailUrlExtractor || !listingPages.length) return [];

  const pages =
    source?.source_kind === 'aggregator' ||
    ['21-21-design-sight', 'kiang-malingue', 'kyoto-youme-triennale'].includes(source?.slug)
      ? listingPages
      : listingPages.slice(0, 1);

  return [
    ...new Set(
      pages.flatMap((listingPage) => detailUrlExtractor(listingPage.html, listingPage.url, source)),
    ),
  ];
}

const sourceSpecificSkipMatchers = {
  'arts-science-kyoto'(eventData) {
    return classifyEventTiming(eventData, toJapanDate(new Date())) === 'past' ? 'past event' : null;
  },
  kankakari(eventData) {
    return classifyEventTiming(eventData, toJapanDate(new Date())) === 'past' ? 'past event' : null;
  },
  'koen-kyoto'(eventData) {
    return classifyEventTiming(eventData, toJapanDate(new Date())) === 'past' ? 'past event' : null;
  },
  'taka-ishii-gallery'(eventData) {
    return classifyEventTiming(eventData, toJapanDate(new Date())) === 'past' ? 'past event' : null;
  },
  'kyoto-city-kyocera-museum-of-art'(eventData) {
    return /(\bCollection Room\b|コレクションルーム)/iu.test(eventData?.title ?? '')
      ? 'title contains Collection Room'
      : null;
  },
  momak(eventData) {
    return /\bcalendar\b/i.test(eventData?.title ?? '') ? 'title contains calendar' : null;
  },
  'para-site'(eventData) {
    return classifyEventTiming(eventData, toDateInTimeZone(new Date(), 'Asia/Hong_Kong')) === 'past'
      ? 'past event'
      : null;
  },
  'galerie-du-monde'(eventData) {
    return /\b(?:gdm\s+)?Taipei\b/i.test(eventData?.title ?? '') ? 'title contains Taipei' : null;
  },
  'sin-sin-fine-art'(eventData) {
    return classifyEventTiming(eventData, toDateInTimeZone(new Date(), 'Asia/Hong_Kong')) === 'past'
      ? 'past event'
      : null;
  },
};

function getSourceSpecificSkipReason(source, eventData) {
  const matcher = sourceSpecificSkipMatchers[source.slug];
  return matcher ? matcher(eventData) : null;
}

const sourceContextLoaders = {
  // JA and EN exhibition pages use unrelated ids and only link to each other's listing,
  // so pair EN detail pages to JA events by the date range on the EN listing cards.
  async 'fukuda-art-museum'({ userAgent, env, crawlContext, diagnostics, source }) {
    const urlsBySchedule = new Map();
    let pagesFetched = 0;
    for (const listingUrl of source.locales?.en?.start_urls ?? []) {
      try {
        const page = await fetchHtml(listingUrl, userAgent, env, {
          renderMode: 'never',
          context: { ...crawlContext, locale: 'en' },
        });
        recordFetchedPage(diagnostics, page);
        pagesFetched += 1;
        for (const [key, url] of extractFukudaListingUrlsBySchedule(page.html, listingUrl)) {
          if (!urlsBySchedule.has(key)) urlsBySchedule.set(key, url);
        }
      } catch (error) {
        console.warn(
          `Fukuda EN listing skipped (${listingUrl}): ${error instanceof Error ? error.message : error}`,
        );
      }
    }

    return {
      sourceContext: { nativeLocaleUrlsBySchedule: { en: urlsBySchedule } },
      pagesFetched,
    };
  },
  async momak({ userAgent, env, crawlContext, diagnostics, source, crawlRun }) {
    const accessPage = await fetchHtml(
      'https://www.momak.go.jp/English/guide/access.html',
      userAgent,
      env,
      {
        renderMode: 'never',
        context: crawlContext,
      },
    );
    recordFetchedPage(diagnostics, accessPage);
    await upsertRawPage(env, source.id, crawlRun.id, 'detail', accessPage);

    return {
      sourceContext: { accessHtml: accessPage.html },
      pagesFetched: 1,
    };
  },
  async 'sen-oku-hakukokan'({ userAgent, env, crawlContext, diagnostics, source, crawlRun }) {
    const accessPage = await fetchHtml(
      'https://sen-oku.or.jp/kyoto/facility/access',
      userAgent,
      env,
      {
        renderMode: 'never',
        context: crawlContext,
      },
    );
    recordFetchedPage(diagnostics, accessPage);
    await upsertRawPage(env, source.id, crawlRun.id, 'detail', accessPage);

    return {
      sourceContext: { accessHtml: accessPage.html },
      pagesFetched: 1,
    };
  },
  async kyotographie({ userAgent, env, crawlContext, diagnostics, source, crawlRun }) {
    const planPage = await fetchHtml(
      'https://www.kyotographie.jp/en/plan_your_visit/',
      userAgent,
      env,
      {
        renderMode: 'never',
        context: crawlContext,
      },
    );
    recordFetchedPage(diagnostics, planPage);
    await upsertRawPage(env, source.id, crawlRun.id, 'detail', planPage);

    return {
      sourceContext: {
        festivalSchedule: extractKyotographieFestivalSchedule(planPage.html),
      },
      pagesFetched: 1,
    };
  },
};

export {
  templeSourceAdapters,
  detailUrlExtractors,
  eventExtractors,
  extractSourceSpecificDetailUrls,
  sourceSpecificSkipMatchers,
  getSourceSpecificSkipReason,
  sourceContextLoaders,
};
