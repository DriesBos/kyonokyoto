import type { ReactNode } from 'react';
import RootDocument, { rootMetadata, rootViewport } from '@/app/RootDocument';

export const metadata = rootMetadata;
export const viewport = rootViewport;

// Root layout for /about/: English only, Kyoto colours (Kyoto-only launch).
export default function AboutLayout({ children }: { children: ReactNode }) {
  return (
    <RootDocument city="kyoto" locale="en">
      {children}
    </RootDocument>
  );
}
