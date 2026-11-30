export * as ConfigNetwork from "./network.js"

import { Schema } from "effect"
import { optional } from "../schema.js"

const StringOrArray = Schema.Union([Schema.String, Schema.Array(Schema.String)])

export class Info extends Schema.Class<Info>("Config.Network")({
  proxy: Schema.Union([Schema.String, Schema.Literal(false)])
    .pipe(optional)
    .annotate({
      description:
        "Corporate HTTP/HTTPS proxy URL (e.g. http://proxy.corp.internal:8080), or false to force direct connections",
    }),
  httpProxy: Schema.String.pipe(optional).annotate({
    description: "Explicit proxy URL for plain HTTP/WS requests",
  }),
  httpsProxy: Schema.String.pipe(optional).annotate({
    description: "Explicit proxy URL for HTTPS/WSS requests",
  }),
  noProxy: StringOrArray.pipe(optional).annotate({
    description:
      "Hosts, domain suffixes (.corp.internal), or IPv4 CIDR ranges (10.0.0.0/8) that bypass the proxy",
  }),
  caCert: StringOrArray.pipe(optional).annotate({
    description:
      "Path(s) to PEM root CA certificate bundle(s) or inline PEM text trusted in addition to system CAs",
  }),
  tlsRejectUnauthorized: Schema.Boolean.pipe(optional).annotate({
    description: "Verify TLS server certificates (default: true; set false only for internal self-signed PoCs)",
  }),
  offline: Schema.Boolean.pipe(optional).annotate({
    description: "Strict air-gapped mode: block external package registry installs and remote asset fetches",
  }),
}) {}
