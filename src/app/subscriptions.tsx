import { Redirect } from 'expo-router';

export default function SubscriptionsRoute() {
  return (
    <Redirect
      href={{
        pathname: '/dashboard',
        params: { tab: 'bills', billsTab: 'plans' },
      }}
    />
  );
}
