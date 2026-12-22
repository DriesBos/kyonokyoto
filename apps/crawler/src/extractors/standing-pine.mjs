import { extractGenericEvent } from '../generic-extractor.mjs';

function extractStandingPineEvent(detailHtml, source, detailUrl) {
  const event = extractGenericEvent(detailHtml, source, detailUrl);
  const title = event.title.split('|')[0]?.trim();

  return {
    ...event,
    title: title || event.title,
  };
}

export { extractStandingPineEvent };
