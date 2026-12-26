import Constants, { ExecutionEnvironment } from 'expo-constants';

/** Expo Go doesn't have LiveKit's native code, so there Pal can do everything except talk live. */
export const canTalk = Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
