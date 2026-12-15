'use client';

import { useParams } from 'next/navigation';
import RdoEditor from '@/components/rdo/RdoEditor';

export default function EditarRdoPage() {
  const { id } = useParams();
  return <RdoEditor key={String(id)} rdoId={String(id)} />;
}
