import { WalletProfileView } from "@/components/profile/WalletProfileView";

export default async function ProfilePage({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  return <WalletProfileView address={address} />;
}
