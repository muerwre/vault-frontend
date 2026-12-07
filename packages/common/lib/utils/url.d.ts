/**
 * The WHATWG `URL`, present in browsers and Node alike. Declared here rather
 * than pulling in DOM or Node typings, so nothing platform-bound slips in.
 */
declare class URL {
  constructor(url: string, base?: string);
  readonly protocol: string;
  readonly hostname: string;
  readonly port: string;
  readonly origin: string;
  readonly pathname: string;
  readonly username: string;
  readonly password: string;
}
