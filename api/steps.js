import { handleApi } from "../lib/core.js";
import { getFeed } from "./_feed.js";

export const GET = (request) => handleApi(request, process.env, getFeed);
export const OPTIONS = (request) => handleApi(request, process.env, getFeed);
