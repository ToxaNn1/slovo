import { createServer } from 'node:http';

import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { QUOTE_CHECK_PAGE_MAX_CHARS } from './quote-check';
import { connectTo, NETWORK_PORTS, networkSourcePages, type PageRequest } from './source-pages';

interface Asked {
  readonly url: string;
  readonly address: string;
  readonly init: PageRequest;
}

/**
 * The network's source pages over a fake web whose hosts resolve as
 * `addresses` says, `public.example` to a public address; each URL answers
 * `answers[url]` or a page `ok`. Time stands still unless a wait moves it.
 */
function web({
  answers = {},
  addresses = {},
}: {
  answers?: Record<string, () => Response>;
  addresses?: Record<string, readonly string[]>;
} = {}) {
  const asked: Asked[] = [];
  const waits: number[] = [];
  let now = 1_000_000;
  const pages = networkSourcePages({
    fetch: (url, address, init) => {
      asked.push({ url, address, init });
      return Promise.resolve(answers[url]?.() ?? new Response('ok'));
    },
    resolve: (hostname) =>
      Promise.resolve(
        addresses[hostname] ?? (hostname === 'public.example' ? ['93.184.215.14'] : []),
      ),
    clock: { now: () => new Date(now) },
    wait: (ms) => {
      waits.push(ms);
      now += ms;
      return Promise.resolve();
    },
  });
  return {
    pages,
    asked,
    waits,
    pass: (ms: number) => {
      now += ms;
    },
  };
}

const redirect =
  (location: string, status = 302) =>
  () =>
    new Response(null, { status, headers: { location } });

describe('a source page over the network', () => {
  it.each([
    ['http://0.1.2.3/'],
    ['http://10.9.9.9/'],
    ['http://100.127.255.255/'],
    ['http://127.0.0.1/'],
    ['http://169.254.169.254/'],
    ['http://172.31.0.1/'],
    ['http://192.0.0.8/'],
    ['http://192.0.2.1/'],
    ['http://192.168.1.1/'],
    ['http://198.19.0.1/'],
    ['http://198.51.100.7/'],
    ['http://203.0.113.9/'],
    ['http://224.0.0.1/'],
    ['http://255.255.255.255/'],
    ['::'],
    ['::1'],
    ['::ffff:8.8.8.8'],
    ['64:ff9b::808:808'],
    ['64:ff9b:1::1'],
    ['100::1'],
    ['2001:0:4136:e378:8000:63bf:3fff:fdd2'],
    ['2001:db8::1'],
    ['2002:a00:1::1'],
    ['fd00::1'],
    ['fe80::1'],
    ['ff02::1'],
  ])('refuses %s, an address no source may reach, asking nothing', async (target) => {
    const { pages, asked } = web({ addresses: { 'six.example': [target] } });
    const url = target.startsWith('http') ? target : 'http://six.example/';

    await expect(pages.get(url)).rejects.toThrow('is not a public address');
    expect(asked).toEqual([]);
  });

  it.each([
    ['http://8.8.8.8/', '8.8.8.8'],
    ['http://172.32.0.1/', '172.32.0.1'],
    ['http://100.128.0.1/', '100.128.0.1'],
    ['http://six.example/', '2606:4700::1111'],
  ])('asks %s, a public address, at that address', async (url, address) => {
    const { pages, asked } = web({ addresses: { 'six.example': ['2606:4700::1111'] } });

    await expect(pages.get(url)).resolves.toEqual({ status: 200, body: 'ok' });
    expect(asked.map((one) => one.address)).toEqual([address]);
  });

  it.each([
    'http://localhost/',
    'http://LocalHost./',
    'http://printer.local/',
    'http://internal/',
    'http://backend.railway.internal/',
  ])('refuses %s, a name that leads only inside, asking no DNS', async (url) => {
    const { pages, asked } = web({ addresses: { localhost: ['93.184.215.14'] } });

    await expect(pages.get(url)).rejects.toThrow('is an internal name');
    expect(asked).toEqual([]);
  });

  it('asks names that only end like an inside one', async () => {
    const { pages, asked } = web({
      addresses: { 'notlocal.example': ['93.184.215.14'], 'internal.example': ['93.184.215.15'] },
    });

    await pages.get('http://notlocal.example/');
    await pages.get('http://internal.example/');

    expect(asked.map((one) => one.address)).toEqual(['93.184.215.14', '93.184.215.15']);
  });

  it('refuses a host that resolves to nothing, to a non-address or to any inside address', async () => {
    const { pages, asked } = web({
      addresses: { 'mixed.example': ['93.184.215.14', '10.0.0.1'], 'odd.example': ['not-an-ip'] },
    });

    await expect(pages.get('http://nothing.example/')).rejects.toThrow(
      'refused: nothing.example is not a public address',
    );
    await expect(pages.get('http://mixed.example/')).rejects.toThrow('is not a public address');
    await expect(pages.get('http://odd.example/')).rejects.toThrow('is not a public address');
    expect(asked).toEqual([]);
  });

  it('refuses an address that is not on the web', async () => {
    const { pages } = web();

    await expect(pages.get('ftp://public.example/file')).rejects.toThrow(
      'refused: ftp: is not a web address',
    );
  });

  it('asks the first address the host resolves to, with the user agent and a timeout', async () => {
    const { pages, asked } = web({
      addresses: { 'two.example': ['93.184.215.14', '2606:4700::1111'] },
    });

    await pages.get('https://two.example/word');

    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({
      url: 'https://two.example/word',
      address: '93.184.215.14',
      init: { headers: { 'user-agent': 'SLOVO quote check' } },
    });
    expect(asked[0]?.init.signal).toBeInstanceOf(AbortSignal);
    expect(asked[0]?.init.signal.aborted).toBe(false);
  });

  it('encodes the URL once: a written word, an encoded one and a broken escape', async () => {
    const { pages, asked } = web();

    await pages.get('https://public.example/слово');
    await pages.get('https://public.example/%D1%81%D0%BB');
    await pages.get('https://public.example/a%E0%A4%A');

    expect(asked.map((one) => one.url)).toEqual([
      'https://public.example/%D1%81%D0%BB%D0%BE%D0%B2%D0%BE',
      'https://public.example/%D1%81%D0%BB',
      'https://public.example/a%25E0%25A4%25A',
    ]);
  });

  it('waits 2 seconds between two requests to one host, and not for another host', async () => {
    const { pages, waits, pass } = web({ addresses: { 'other.example': ['93.184.215.16'] } });

    await pages.get('https://public.example/1');
    await pages.get('https://other.example/1');
    expect(waits).toEqual([]);
    pass(500);
    await pages.get('https://public.example/2');
    expect(waits).toEqual([1500]);
    await pages.get('https://public.example/3');
    expect(waits).toEqual([1500, 2000]);
    pass(2000);
    await pages.get('https://public.example/4');
    expect(waits).toEqual([1500, 2000]);
  });

  it('follows a redirect, relative or not, and answers the page it ends on', async () => {
    const { pages, asked } = web({
      answers: {
        'https://public.example/old': redirect('/new', 301),
        'https://public.example/new': redirect('https://public.example/final', 308),
        'https://public.example/final': () => new Response('the page', { status: 200 }),
      },
    });

    await expect(pages.get('https://public.example/old')).resolves.toEqual({
      status: 200,
      body: 'the page',
    });
    expect(asked.map((one) => one.url)).toEqual([
      'https://public.example/old',
      'https://public.example/new',
      'https://public.example/final',
    ]);
  });

  it('answers a status outside 3xx, or a 3xx without a location, as it is', async () => {
    const { pages, asked } = web({
      answers: {
        'https://public.example/gone': () =>
          new Response('gone', { status: 404, headers: { location: '/x' } }),
        'https://public.example/odd': () =>
          new Response('fine', { status: 299, headers: { location: '/x' } }),
        'https://public.example/bare': () => new Response('bare', { status: 302 }),
        'https://public.example/empty': () => new Response(null, { status: 204 }),
      },
    });

    await expect(pages.get('https://public.example/gone')).resolves.toEqual({
      status: 404,
      body: 'gone',
    });
    await expect(pages.get('https://public.example/odd')).resolves.toEqual({
      status: 299,
      body: 'fine',
    });
    await expect(pages.get('https://public.example/bare')).resolves.toEqual({
      status: 302,
      body: 'bare',
    });
    await expect(pages.get('https://public.example/empty')).resolves.toEqual({
      status: 204,
      body: '',
    });
    expect(asked).toHaveLength(4);
  });

  it('follows five redirects and refuses a sixth', async () => {
    const answers = Object.fromEntries(
      Array.from({ length: 7 }, (_, hop) => [
        `https://public.example/${String(hop)}`,
        redirect(`/${String(hop + 1)}`),
      ]),
    );
    const fifth = web({
      answers: { ...answers, 'https://public.example/5': () => new Response('end') },
    });
    const sixth = web({ answers });

    await expect(fifth.pages.get('https://public.example/0')).resolves.toEqual({
      status: 200,
      body: 'end',
    });
    await expect(sixth.pages.get('https://public.example/0')).rejects.toThrow(
      'more than 5 redirects',
    );
    expect(sixth.asked).toHaveLength(6);
  });

  it('cancels the body of a redirect it follows', async () => {
    let cancelled = false;
    const { pages } = web({
      answers: {
        'https://public.example/old': () =>
          new Response(
            new ReadableStream({
              cancel() {
                cancelled = true;
              },
            }),
            { status: 302, headers: { location: '/new' } },
          ),
      },
    });

    await pages.get('https://public.example/old');

    expect(cancelled).toBe(true);
  });

  it('reads at most four bytes per kept character of a page, and stops reading there', async () => {
    const max = QUOTE_CHECK_PAGE_MAX_CHARS * 4;
    let pulls = 0;
    let cancelled = false;
    const chunk = new TextEncoder().encode('a'.repeat(100_000));
    const { pages } = web({
      answers: {
        'https://public.example/huge': () =>
          new Response(
            new ReadableStream<Uint8Array>({
              pull(controller) {
                pulls += 1;
                controller.enqueue(chunk);
              },
              cancel() {
                cancelled = true;
              },
            }),
          ),
        'https://public.example/exact': () => new Response('b'.repeat(max)),
      },
    });

    const huge = await pages.get('https://public.example/huge');
    const exact = await pages.get('https://public.example/exact');

    expect(huge.body).toHaveLength(max);
    expect(cancelled).toBe(true);
    expect(pulls).toBeLessThanOrEqual(Math.ceil(max / chunk.byteLength) + 2);
    expect(exact.body).toHaveLength(max);
  });

  it('decodes a character split between two chunks', async () => {
    const bytes = new TextEncoder().encode('слово');
    const { pages } = web({
      answers: {
        'https://public.example/split': () =>
          new Response(
            new ReadableStream<Uint8Array>({
              start(controller) {
                controller.enqueue(bytes.subarray(0, 3));
                controller.enqueue(bytes.subarray(3));
                controller.close();
              },
            }),
          ),
      },
    });

    await expect(pages.get('https://public.example/split')).resolves.toEqual({
      status: 200,
      body: 'слово',
    });
  });
});

/** Starts an HTTP server on this machine's loopback for the test, and gives its port. */
async function localServer(handler: Parameters<typeof createServer>[1]): Promise<number> {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  onTestFinished(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      }),
  );
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('no port');
  return address.port;
}

const request = (headers: Record<string, string> = {}): PageRequest => ({
  headers,
  signal: AbortSignal.timeout(5000),
});

describe('a request to a checked address', () => {
  it('refuses an address that is not one', async () => {
    await expect(connectTo('http://public.example/', 'public.example', request())).rejects.toThrow(
      'not an address: public.example',
    );
  });

  it('sends the headers and keeps every repeated header of the answer', async () => {
    let userAgent: string | undefined;
    let method: string | undefined;
    const port = await localServer((incoming, response) => {
      userAgent = incoming.headers['user-agent'];
      method = incoming.method;
      response.setHeader('set-cookie', ['a=1', 'b=2']);
      response.writeHead(200, { 'content-type': 'text/plain', 'x-empty': '' }).end('body');
    });

    const response = await connectTo(
      `http://page.invalid:${String(port)}/`,
      '127.0.0.1',
      request({ 'user-agent': 'SLOVO quote check' }),
    );

    expect(userAgent).toBe('SLOVO quote check');
    expect(method).toBe('GET');
    expect(response.headers.getSetCookie()).toEqual(['a=1', 'b=2']);
    expect(response.headers.get('content-type')).toBe('text/plain');
    expect(response.headers.get('x-empty')).toBe('');
    expect(await response.text()).toBe('body');
  });

  it('answers a status without a body with none', async () => {
    const port = await localServer((_incoming, response) => {
      response.writeHead(204).end();
    });

    const response = await connectTo(
      `http://page.invalid:${String(port)}/`,
      '127.0.0.1',
      request(),
    );

    expect(response.status).toBe(204);
    expect(response.body).toBeNull();
  });

  it('streams a long page whole, as fast as it is read', async () => {
    const page = 'x'.repeat(5_000_000);
    const port = await localServer((_incoming, response) => {
      response.writeHead(200).end(page);
    });

    const response = await connectTo(
      `http://page.invalid:${String(port)}/`,
      '127.0.0.1',
      request(),
    );

    expect(await response.text()).toBe(page);
  });

  it('stops the download when the reader cancels it', async () => {
    let closed = false;
    const port = await localServer((incoming, response) => {
      response.writeHead(200);
      response.write('x'.repeat(1_000_000));
      incoming.socket.on('close', () => {
        closed = true;
      });
    });

    const response = await connectTo(
      `http://page.invalid:${String(port)}/`,
      '127.0.0.1',
      request(),
    );
    const reader = response.body?.getReader();
    await reader?.read();
    await reader?.cancel();
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(closed).toBe(true);
  });

  it('stops the download when the reader cancels it among many small chunks', async () => {
    const chunk = `64\r\n${'x'.repeat(100)}\r\n`;
    const port = await localServer((incoming) => {
      incoming.socket.write(
        `HTTP/1.1 200 OK\r\ntransfer-encoding: chunked\r\n\r\n${chunk.repeat(400)}`,
      );
    });
    const thrown: unknown[] = [];
    const caught = (error: unknown) => thrown.push(error);
    process.on('uncaughtException', caught);
    onTestFinished(() => {
      process.off('uncaughtException', caught);
    });

    for (let taken = 1; taken <= 6; taken += 1) {
      const response = await connectTo(
        `http://page.invalid:${String(port)}/`,
        '127.0.0.1',
        request(),
      );
      const reader = response.body?.getReader();
      for (let index = 0; index < taken; index += 1) {
        expect((await reader?.read())?.value?.byteLength).toBe(100);
      }
      await reader?.cancel();
      await new Promise((resolve) => setTimeout(resolve, 20));
    }

    expect(thrown).toEqual([]);
  });

  it('fails a page that answers by switching protocols, and closes its connection', async () => {
    let closed = false;
    const port = await localServer((incoming) => {
      incoming.socket.on('close', () => {
        closed = true;
      });
      incoming.socket.write(
        'HTTP/1.1 101 Switching Protocols\r\nconnection: Upgrade\r\nupgrade: x\r\n\r\n',
      );
    });

    await expect(
      connectTo(`http://page.invalid:${String(port)}/`, '127.0.0.1', request()),
    ).rejects.toThrow('switched protocols');
    await vi.waitFor(() => {
      expect(closed).toBe(true);
    });
  });

  it('fails a page whose connection breaks', async () => {
    const port = await localServer((incoming, response) => {
      response.writeHead(200);
      response.write('part');
      setTimeout(() => incoming.socket.destroy(), 50);
    });

    const response = await connectTo(
      `http://page.invalid:${String(port)}/`,
      '127.0.0.1',
      request(),
    );

    await expect(response.text()).rejects.toThrow();
  });

  it('fails when nothing answers at the address', async () => {
    const port = await localServer((_incoming, response) => response.end());

    await expect(
      connectTo(
        `http://page.invalid:${String(port + 1 === 65536 ? 1 : port + 1)}/`,
        '127.0.0.1',
        request(),
      ),
    ).rejects.toThrow();
  });

  it('fails when the system refuses the connection at once', async () => {
    // A broadcast address, to which no system opens a TCP connection.
    await expect(connectTo('http://page.invalid/', '255.255.255.255', request())).rejects.toThrow();
  });
});

describe('the ports of the running Cron service', () => {
  it('resolves a name, reads the time and waits', async () => {
    await expect(NETWORK_PORTS.resolve('localhost')).resolves.toContain('127.0.0.1');
    expect(Math.abs(NETWORK_PORTS.clock.now().getTime() - Date.now())).toBeLessThan(1000);
    const before = performance.now();
    await NETWORK_PORTS.wait(30);
    expect(performance.now() - before).toBeGreaterThanOrEqual(29);
  });
});
