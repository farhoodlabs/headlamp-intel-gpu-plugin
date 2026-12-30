import {
  NameValueTable,
  SectionBox,
  StatusLabel,
} from '@kinvolk/headlamp-plugin/lib/CommonComponents';
import React from 'react';
import { useT } from '../../i18n';

interface MessageProps {
  title: string;
  status: 'warning' | 'error';
  message: string;
  /** Extra rows, such as what to do about it */
  details?: Array<{ name: string; value: React.ReactNode }>;
}

/** A titled box for errors and empty states */
export function Message({ title, status, message, details = [] }: MessageProps) {
  const t = useT();
  return (
    <SectionBox title={title}>
      <NameValueTable
        rows={[
          { name: t('Status'), value: <StatusLabel status={status}>{message}</StatusLabel> },
          ...details,
        ]}
      />
    </SectionBox>
  );
}
