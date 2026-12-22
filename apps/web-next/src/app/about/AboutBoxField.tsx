'use client';

import { useRef } from 'react';
import { type StaticPageBoxes, aboutBoxLayout, staticPageBoxes } from '@/lib/boxCluster';
import { BoxEdge, BoxSides, boxLift } from '../blocks/BoxFrame';
import { slotStyle, useBoxBob } from '../BoxCluster';
import clusterStyles from '../BoxCluster.module.sass';
import styles from './page.module.sass';

// About hero backdrop (Dries 2026-12-21): the time dividers' bobbing boxes spread around the
// page, with the middle cells kept empty for the centred title and paragraph. Decorative only.
// The privacy page uses it too, with its own words and a clear middle column.
export default function AboutBoxField({ page = 'about' }: { page?: StaticPageBoxes }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const boxes = aboutBoxLayout(staticPageBoxes[page].labels, `kyoto-${page}`, page);
  useBoxBob(rootRef);

  return (
    <div ref={rootRef} className={styles.boxField} data-page={page} aria-hidden="true">
      {boxes.map((box, index) => (
        <span
          className={`${styles.slot} ${box.slots.medium ? '' : styles.hiddenMedium} ${box.slots.small ? '' : styles.hiddenSmall}`}
          key={index}
          style={slotStyle(box)}
        >
          <span
            className={clusterStyles.box}
            data-cluster-box
            style={{ '--bob-lift': box.lift } as React.CSSProperties}
          >
            <BoxSides />
            <span className={`${clusterStyles.front} ${boxLift}`}>{box.label}</span>
            <BoxEdge />
          </span>
        </span>
      ))}
    </div>
  );
}
