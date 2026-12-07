import { permanentRedirect } from 'next/navigation';

export default function TrackOrderRedirectPage() {
  permanentRedirect('/track');
}
