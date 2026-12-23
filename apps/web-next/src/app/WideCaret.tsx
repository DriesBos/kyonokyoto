'use client';

import { useEffect, useRef, type RefObject } from 'react';
import styles from './WideCaret.module.sass';

// Dries 2026-12-23: every text field gets a caret as wide as the site's lines (--stroke-width).
// Browsers can't widen their own caret, so the field's caret is hidden (caret-color: transparent)
// and this line is drawn where it would be, measured with a hidden copy of the field. Render it as
// a sibling of the field, inside any positioned parent. `off` hides it (the newsletter's empty
// field has its own pulsing line).

type Field = HTMLInputElement | HTMLTextAreaElement;

const COPIED = [
  'boxSizing',
  'width',
  'height',
  'overflowX',
  'overflowY',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'borderStyle',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'fontStyle',
  'fontVariant',
  'fontWeight',
  'fontStretch',
  'fontSize',
  'fontFamily',
  'lineHeight',
  'textAlign',
  'textTransform',
  'textIndent',
  'letterSpacing',
  'wordSpacing',
  'tabSize',
] as const;

/** Caret position inside the field's border box, in unscaled CSS pixels. */
function caretPoint(field: Field, index: number) {
  const style = getComputedStyle(field);
  const mirror = document.createElement('div');
  for (const key of COPIED) mirror.style[key] = style[key];
  const isInput = field instanceof HTMLInputElement;
  Object.assign(mirror.style, {
    position: 'absolute',
    top: '0',
    left: '-9999px',
    visibility: 'hidden',
    whiteSpace: isInput ? 'pre' : 'pre-wrap',
    overflowWrap: isInput ? 'normal' : 'break-word',
  });
  mirror.textContent = field.value.slice(0, index);
  const mark = document.createElement('span');
  mark.textContent = field.value.slice(index) || '.';
  mirror.append(mark);
  document.body.append(mirror);
  const fontSize = parseFloat(style.fontSize);
  const point = {
    x: mark.offsetLeft - field.scrollLeft,
    // 1em tall, centred in the glyph box
    y: mark.offsetTop + (mark.offsetHeight - fontSize) / 2 - field.scrollTop,
    height: fontSize,
  };
  mirror.remove();
  return point;
}

export function WideCaret({
  field,
  off = false,
}: {
  field: RefObject<Field | null>;
  off?: boolean;
}) {
  const caretRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = field.current;
    const caret = caretRef.current;
    if (!el || !caret) return;
    el.dataset.wideCaret = '';
    let frame = 0;

    const hide = () => caret.removeAttribute('data-on');
    const place = () => {
      frame = 0;
      const collapsed = el.selectionStart === el.selectionEnd;
      if (off || document.activeElement !== el || el.readOnly || !collapsed) return hide();
      const point = caretPoint(el, el.selectionStart ?? el.value.length);
      const box = el.getBoundingClientRect();
      const parent = (caret.offsetParent ?? document.body).getBoundingClientRect();
      const scale = el.offsetWidth ? box.width / el.offsetWidth : 1;
      // outside the field's visible box (scrolled away): no caret
      if (
        point.x < 0 ||
        point.x > el.clientWidth + 1 ||
        point.y + point.height < 0 ||
        point.y > el.clientHeight
      ) {
        return hide();
      }
      caret.style.transform = `translate(${box.left - parent.left + point.x * scale}px, ${box.top - parent.top + point.y * scale}px) scale(${scale})`;
      caret.style.height = `${point.height}px`;
      // restart the blink so the caret stays solid while it moves
      caret.removeAttribute('data-on');
      void caret.offsetWidth;
      caret.setAttribute('data-on', '');
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };

    const events = ['focus', 'input', 'keyup', 'pointerup', 'scroll', 'select'] as const;
    for (const type of events) el.addEventListener(type, schedule);
    el.addEventListener('blur', hide);
    document.addEventListener('selectionchange', schedule);
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      for (const type of events) el.removeEventListener(type, schedule);
      el.removeEventListener('blur', hide);
      document.removeEventListener('selectionchange', schedule);
      window.removeEventListener('resize', schedule);
      delete el.dataset.wideCaret;
    };
  }, [field, off]);

  return <span ref={caretRef} className={styles.caret} aria-hidden="true" />;
}
