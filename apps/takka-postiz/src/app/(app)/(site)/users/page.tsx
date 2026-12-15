export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { isGeneralServerSide } from '@gitroom/helpers/utils/is.general.server.side';
import { UsersComponent } from '@gitroom/takka-postiz/components/users/users.component';

export const metadata: Metadata = {
  title: `${isGeneralServerSide() ? 'Takka' : 'Gitroom'} Users`,
  description: '',
};

export default async function Page() {
  return <UsersComponent />;
}
