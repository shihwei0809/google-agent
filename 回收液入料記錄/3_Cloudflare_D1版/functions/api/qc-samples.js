export async function onRequestGet() {
    try {
        const res = await fetch(`https://qc-samples.pages.dev/api?action=getSamples&_t=${Date.now()}`, {
            headers: { 'Accept': 'application/json' },
        });
        const text = await res.text();
        return new Response(text, {
            status: res.status,
            headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'no-store',
            },
        });
    } catch (err) {
        return new Response(JSON.stringify({ value: [], error: err.message }), {
            status: 200,
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
        });
    }
}
