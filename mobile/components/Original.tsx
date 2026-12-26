import React from 'react';
import { Image, useWindowDimensions } from 'react-native';

import { Sheet } from '@/components/ui';
import { API, authHeaders } from '@/lib/api';
import type { Doc } from '@/lib/types';

/** The paper itself. The server turns each page of a PDF into a picture. */
export function Original({ doc, open, onClose }: { doc: Doc; open: boolean; onClose: () => void }) {
  const { width } = useWindowDimensions();
  const pages = doc.is_photo ? [`/documents/${doc.id}/scan`] : Array.from({ length: doc.pages }, (_, i) => `/documents/${doc.id}/page/${i + 1}`);
  return (
    <Sheet title="The original" open={open} onClose={onClose}>
      {pages.map((path, i) => <Image key={path} source={{ uri: API + path, headers: authHeaders() }} accessibilityLabel={pages.length > 1 ? `Page ${i + 1} of ${pages.length}` : 'The scanned paper'} resizeMode="contain" style={{ width: '100%', height: Math.min(width - 36, 584) * 1.415, borderRadius: 12 }} />)}
    </Sheet>
  );
}
