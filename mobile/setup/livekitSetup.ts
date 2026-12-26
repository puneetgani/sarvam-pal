import { LogBox } from 'react-native';

import { canTalk } from '@/lib/live';

if (canTalk) require('@livekit/react-native').registerGlobals();

// useSession tries to warm up a connection before there is a call. Pal only gets a token when someone taps the button.
// Hanging up while Pal is mid-sentence cuts off LiveKit's own transcript stream, which it reports as an error.
LogBox.ignoreLogs(['Room.prepareConnection failed', 'Room disconnected in the middle of receiving data', 'not found in receiverGetStats']);
