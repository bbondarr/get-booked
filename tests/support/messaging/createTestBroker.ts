import { randomUUID } from "node:crypto";

export interface QueuedMessage {
    readonly payload: string;
    readonly properties: { readonly headers?: Readonly<Record<string, unknown>> };
}

export interface TestBroker {
    /** Pass as RABBITMQ_URL to the code under test. */
    readonly url: string;
    /** Messages waiting in a queue; they stay there. Empty when the queue does not exist. */
    peek(queue: string): Promise<QueuedMessage[]>;
    /** Puts raw content into a queue, as a broken or foreign publisher would. */
    put(queue: string, content: string): Promise<void>;
    /** Cuts every client connection, like a restart of RabbitMQ. Returns how many. */
    dropConnections(): Promise<number>;
    /** Deletes all queues and messages. */
    clear(): Promise<void>;
    close(): Promise<void>;
}

/** A virtual host of its own for one test file: queues with the same names do not mix. */
export async function createTestBroker(): Promise<TestBroker> {
    const amqpUrl = process.env["TEST_RABBITMQ_URL"];
    const httpUrl = process.env["TEST_RABBITMQ_HTTP_URL"];

    if (!amqpUrl || !httpUrl) {
        throw new Error("TEST_RABBITMQ_URL is not set; run through `npm test` so globalSetup starts RabbitMQ");
    }

    const vhost = `test_${randomUUID().replaceAll("-", "")}`;

    const request = async (method: string, path: string, body?: unknown): Promise<Response> =>
        fetch(new URL(`/api/${path}`, httpUrl), {
            method,
            headers: {
                authorization: `Basic ${Buffer.from("guest:guest").toString("base64")}`,
                "content-type": "application/json",
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });

    const call = async (method: string, path: string, body?: unknown): Promise<Response> => {
        const response = await request(method, path, body);

        if (!response.ok) {
            throw new Error(`RabbitMQ API ${method} ${path}: ${response.status} ${await response.text()}`);
        }

        return response;
    };

    await call("PUT", `vhosts/${vhost}`);
    await call("PUT", `permissions/${vhost}/guest`, { configure: ".*", write: ".*", read: ".*" });

    const url = new URL(amqpUrl);
    url.username = "guest";
    url.password = "guest";
    url.pathname = `/${vhost}`;

    return {
        url: url.toString(),
        async peek(queue) {
            const response = await request("POST", `queues/${vhost}/${queue}/get`, {
                count: 100,
                ackmode: "ack_requeue_true",
                encoding: "auto",
            });

            return response.ok ? ((await response.json()) as QueuedMessage[]) : [];
        },
        async put(queue, content) {
            await call("POST", `exchanges/${vhost}/amq.default/publish`, {
                properties: { content_type: "application/json" },
                routing_key: queue,
                payload: content,
                payload_encoding: "string",
            });
        },
        async dropConnections() {
            const connections = (await (await call("GET", `vhosts/${vhost}/connections`)).json()) as { name: string }[];

            for (const { name } of connections) {
                await request("DELETE", `connections/${encodeURIComponent(name)}`);
            }

            return connections.length;
        },
        async clear() {
            const queues = (await (await call("GET", `queues/${vhost}`)).json()) as { name: string }[];
            await Promise.all(queues.map(({ name }) => request("DELETE", `queues/${vhost}/${name}`)));
        },
        async close() {
            await call("DELETE", `vhosts/${vhost}`);
        },
    };
}
