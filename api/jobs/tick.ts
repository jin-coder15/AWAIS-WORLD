import 'dotenv/config';
import { createApp } from '../../server/app';
import { getSharedRuntime } from '../../server/runtime';

const app = createApp(getSharedRuntime());

export default app;
