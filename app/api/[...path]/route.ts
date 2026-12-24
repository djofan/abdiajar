import { getRuntimeEnvironment, runtimeRequest } from '../../../server/runtime-env.mjs';
import { handleApi } from '../../../server/api.mjs';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;
export const GET = (request:Request) => handleApi(runtimeRequest(request), getRuntimeEnvironment());
export const POST = GET;
export const PATCH = GET;
export const DELETE = GET;
