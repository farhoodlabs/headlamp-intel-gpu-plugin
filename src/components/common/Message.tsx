import {
  NameValueTable,
  SectionBox,
  StatusLabel,
} from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import React from 'react';

interface MessageProps {
  title: string;
  status: 'warning' | 'error';
  message: string;
  /** Extra rows, such as what to do about it */
  details?: Array<{ name: string; value: React.ReactNode }>;
}

/** A titled box for errors and empty states */
export function Message({ title, status, message, details = [] }: MessageProps) {
  return (
    <SectionBox title={title}>
      <NameValueTable
        rows={[
          { name: 'Status', value: <StatusLabel status={status}>{message}</StatusLabel> },
          ...details,
        ]}
      />
    </SectionBox>
  );
}
