import express, { Router } from "express";
import { isBusinessException } from "../../../CleanCode/Shared/Contract/exceptions.js";

// Manual test endpoint (D37), development only:
//   curl -H "Content-Type: application/pdf" --data-binary @samples/<file>.pdf localhost:3000/test/research
// Add ?fresh=true to ignore stored research.
// It has no login and each new brand costs API credit, so it answers only to this machine.

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

export function testResearchRoute(researchPdf: (pdf: Uint8Array, fresh: boolean) => Promise<unknown>): Router {
    const router = Router();

    router.post(
        "/test/research",
        (request, response, next) => {
            if (!LOOPBACK.has(request.socket.remoteAddress ?? "")) {
                response.status(403).json({ error: "Only available on this machine" });

                return;
            }

            next();
        },
        // Only this content type: a web page cannot send it here without the browser asking us first.
        express.raw({ type: "application/pdf", limit: "10mb" }),
        async (request, response) => {
            if (!Buffer.isBuffer(request.body) || request.body.length === 0) {
                response.status(400).json({ error: "Send a PDF as the body, with Content-Type: application/pdf" });

                return;
            }

            try {
                response.json(await researchPdf(new Uint8Array(request.body), request.query["fresh"] === "true"));
            } catch (error) {
                if (!isBusinessException(error)) {
                    throw error;
                }

                response.status(422).json({ error: error.message });
            }
        }
    );

    return router;
}
