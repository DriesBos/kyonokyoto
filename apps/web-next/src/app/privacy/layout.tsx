import type { ReactNode } from 'react';
import RootDocument, { rootMetadata, rootViewport } from '@/app/RootDocument';

export const metadata = rootMetadata;
export const viewport = rootViewport;

// Root layout for /privacy/: English only, Kyoto colours, like /about/.
export default function PrivacyLayout({ children }: { children: ReactNode }) {
  return (
    <RootDocument city="kyoto" locale="en">
      {children}
    </RootDocument>
  );
}
