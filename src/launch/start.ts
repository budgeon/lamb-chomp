/**
 * Imported first by `index.ts`, for its effect: the splash is kept up, and its safety
 * limit counts, before App and its modules load. Kept apart from `launch.ts`, so that
 * a component's tests do not load `expo`.
 */
import * as SplashScreen from 'expo-splash-screen';

import { launch } from './launch';

launch.start(SplashScreen);
