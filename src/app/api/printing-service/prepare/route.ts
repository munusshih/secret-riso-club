import {
  preparePrinting,
  printingFailure,
} from "@/lib/printing-service/payments";
import { requestBody } from "@/lib/square/server";
export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    return await preparePrinting(await requestBody(request));
  } catch (error) {
    return printingFailure(error);
  }
}
