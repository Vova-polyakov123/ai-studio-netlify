/**
 * Адаптер Vercel-style обработчиков (req, res) к формату Netlify Functions.
 * Позволяет держать одну реализацию API для обеих платформ.
 */
export function toNetlify(handler) {
    return async function netlifyHandler(event) {
        const headers = {};
        for (const [key, value] of Object.entries(event.headers || {})) {
            headers[key.toLowerCase()] = value;
        }

        const contentType = String(headers['content-type'] || '');
        let body = null;

        if (event.body !== null && event.body !== undefined) {
            const raw = event.isBase64Encoded
                ? Buffer.from(event.body, 'base64').toString('utf8')
                : event.body;

            if (contentType.includes('application/json')) {
                try {
                    body = JSON.parse(raw);
                } catch {
                    body = null;
                }
            } else {
                body = raw;
            }
        }

        const req = {
            method: event.httpMethod,
            headers,
            body,
            socket: {
                remoteAddress:
                    headers['x-nf-client-connection-ip'] ||
                    headers['x-forwarded-for'] ||
                    'unknown',
            },
        };

        let statusCode = 200;
        const outHeaders = {};
        let payload = '';

        const res = {
            setHeader(name, value) {
                outHeaders[name] = value;
            },
            getHeader(name) {
                return outHeaders[name];
            },
            removeHeader(name) {
                delete outHeaders[name];
            },
            write(chunk) {
                if (chunk !== undefined && chunk !== null) payload += String(chunk);
            },
            end(chunk) {
                if (chunk !== undefined && chunk !== null) payload = String(chunk);
            },
            get statusCode() {
                return statusCode;
            },
            set statusCode(value) {
                statusCode = value;
            },
        };

        await handler(req, res);

        return {
            statusCode,
            headers: outHeaders,
            body: payload,
            isBase64Encoded: false,
        };
    };
}
