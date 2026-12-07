import { connect } from 'tls';

import type { ParsedProxy } from '@vault/common/utils';
import { SocksClient } from 'socks';
import { Agent, ProxyAgent, type Dispatcher } from 'undici';

/**
 * Outbound proxies for services unreachable from some networks (Telegram,
 * YouTube). Each service has its own `*_PROXY_URL` setting; parsing is kept
 * apart from connecting so it can be checked without opening a socket.
 */

export {
  describeProxy,
  parseProxyUrl,
  type ParsedProxy,
  type ProxyKind,
} from '@vault/common/utils';

/**
 * Dispatcher that tunnels through a SOCKS proxy. undici has no
 * SOCKS support of its own, so the TCP connection is established by the SOCKS
 * client and handed back for undici to run TLS over.
 */
export const socksDispatcher = (proxy: ParsedProxy): Dispatcher =>
  new Agent({
    connect: async ({ hostname, port, protocol }, callback) => {
      try {
        const { socket } = await SocksClient.createConnection({
          proxy: {
            host: proxy.host,
            port: proxy.port,
            type: proxy.socksType ?? 5,
            userId: proxy.username,
            password: proxy.password,
          },
          command: 'connect',
          destination: {
            host: hostname,
            port: Number(port) || (protocol === 'https:' ? 443 : 80),
          },
        });

        if (protocol !== 'https:') {
          callback(null, socket);
          return;
        }

        // TLS must terminate at the destination, not at the proxy.
        const secure = connect({ socket, servername: hostname });

        secure.on('error', (error) => callback(error, null));
        secure.on('secureConnect', () => callback(null, secure));
      } catch (error) {
        callback(
          error instanceof Error ? error : new Error(String(error)),
          null,
        );
      }
    },
  });

/**
 * A dispatcher routing through `proxy`. HTTP proxies take their
 * proxy-authorization from the url's credentials.
 */
export const proxyDispatcher = (proxy: ParsedProxy): Dispatcher =>
  proxy.kind === 'socks'
    ? socksDispatcher(proxy)
    : new ProxyAgent({ uri: proxy.url });
