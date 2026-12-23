'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { latestReturnPlace, markReturning } from '@/lib/returnPlace';

// The "back" links (static pages, venue pages): the page they go to opens where the reader left
// it, landing skipped (lib/returnPlace). With `toLatest` the link goes to the last page this tab
// saved a place for (e.g. the Japanese Kyoto page, or a venue page) instead of `href`; someone who
// opened the page directly still goes to `href`.
export default function BackLink({
  href,
  toLatest = false,
  className,
  prefetch,
  children,
}: {
  href: string;
  toLatest?: boolean;
  className?: string;
  prefetch?: boolean;
  children: ReactNode;
}) {
  const [target, setTarget] = useState(href);
  useEffect(() => {
    if (toLatest) setTarget(latestReturnPlace()?.path ?? href);
  }, [href, toLatest]);
  return (
    <Link className={className} href={target} prefetch={prefetch} onClick={markReturning}>
      {children}
    </Link>
  );
}
