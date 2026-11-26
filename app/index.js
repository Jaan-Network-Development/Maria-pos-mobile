import { Redirect } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';

// Entry route ("/"): send the user to the screen that matches the session state.
export default function Index() {
  const { user, setupDone } = useAuth();

  if (!setupDone) return <Redirect href="/setup" />;
  if (!user) return <Redirect href="/login" />;
  return <Redirect href="/billing" />;
}
