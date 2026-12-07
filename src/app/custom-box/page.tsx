import { permanentRedirect } from 'next/navigation';

export default function CustomBoxRedirectPage() {
  permanentRedirect('/build-box');
}
