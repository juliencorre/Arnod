// API de Postman pour les scripts gardés à l'import (docs/plan-v4-postman.md, R6) : pm (variables,
// request, response, test, expect), postman.setEnvironmentVariable, tests[…] hérité. Après
// bruno.js, sur les mêmes données que bru, req et res.
(function () {
  const { input, store, set, text } = globalThis.__arnod;
  const has = (name) => Object.prototype.hasOwnProperty.call(store, String(name));
  const scope = () => ({
    get: (name) => store[String(name)],
    set: (name, value) => {
      store[String(name)] = text(value);
      set[String(name)] = text(value);
    },
    has: (name) => has(name),
    unset: (name) => {
      Reflect.deleteProperty(store, String(name));
    },
    clear: () => undefined,
    toObject: () => Object.assign({}, store),
    replaceIn: (value) => globalThis.bru.interpolate(value),
  });

  const headerList = (get, add, remove) => ({
    get: get,
    has: (name) => get(name) !== undefined,
    add: (header) => add(header.key, header.value),
    upsert: (header) => add(header.key, header.value),
    remove: remove,
    toObject: () => undefined,
  });

  const request = globalThis.req
    ? {
        get url() {
          const url = globalThis.req.getUrl();
          return {
            toString: () => url,
            update: (next) => globalThis.req.setUrl(String(next)),
          };
        },
        get method() {
          return globalThis.req.getMethod();
        },
        set method(value) {
          globalThis.req.setMethod(value);
        },
        get headers() {
          return headerList(
            (name) => globalThis.req.getHeader(name),
            (name, value) => globalThis.req.setHeader(name, value),
            (name) => globalThis.req.deleteHeader(name),
          );
        },
        addHeader: (header) => globalThis.req.setHeader(header.key, header.value),
        removeHeader: (name) => globalThis.req.deleteHeader(name),
        get body() {
          const raw = input.request ? input.request.body : null;
          return {
            raw: raw === null || raw === undefined ? "" : raw,
            update: (next) =>
              globalThis.req.setBody(typeof next === "string" ? next : next && next.raw),
          };
        },
      }
    : undefined;

  const response = input.response
    ? (() => {
        const data = input.response;
        const raw = typeof data.text === "string" ? data.text : JSON.stringify(data.body);
        const value = {
          code: data.status,
          status: String(data.status),
          responseTime: data.duration,
          headers: headerList(
            (name) => data.headers[String(name).toLowerCase()],
            () => undefined,
            () => undefined,
          ),
          json: () => JSON.parse(raw),
          text: () => raw,
        };
        const status = (code) => {
          if (data.status !== code) {
            throw new Error(`statut attendu ${code}, reçu ${data.status}`);
          }
        };
        const header = (name) => {
          if (data.headers[String(name).toLowerCase()] === undefined) {
            throw new Error(`en-tête « ${name} » absent`);
          }
        };
        const range = (low, high, label) => () => {
          if (data.status < low || data.status > high) {
            throw new Error(`statut ${label} attendu, reçu ${data.status}`);
          }
        };
        const be = {};
        Object.defineProperty(be, "ok", { get: range(200, 299, "2xx") });
        Object.defineProperty(be, "success", { get: range(200, 299, "2xx") });
        Object.defineProperty(be, "clientError", { get: range(400, 499, "4xx") });
        Object.defineProperty(be, "serverError", { get: range(500, 599, "5xx") });
        Object.defineProperty(be, "json", {
          get: () => {
            JSON.parse(raw);
          },
        });
        value.to = { have: { status, header, body: () => undefined }, be };
        return value;
      })()
    : undefined;

  globalThis.pm = {
    variables: scope(),
    environment: scope(),
    collectionVariables: scope(),
    globals: scope(),
    iterationData: scope(),
    request: request,
    response: response,
    info: { eventName: input.response ? "test" : "prerequest" },
    test: (name, fn) => globalThis.test(name, fn),
    expect: (value) => globalThis.expect(value),
    sendRequest: () => {
      throw new Error(
        "pm.sendRequest n'est pas pris en charge par Arnod : ajoutez une étape au test.",
      );
    },
    execution: { setNextRequest: () => undefined, skipRequest: () => undefined },
    setNextRequest: () => undefined,
  };
  globalThis.postman = {
    setEnvironmentVariable: (name, value) => globalThis.pm.environment.set(name, value),
    getEnvironmentVariable: (name) => globalThis.pm.environment.get(name),
    setGlobalVariable: (name, value) => globalThis.pm.globals.set(name, value),
    getGlobalVariable: (name) => globalThis.pm.globals.get(name),
    clearEnvironmentVariable: (name) => globalThis.pm.environment.unset(name),
    setNextRequest: () => undefined,
  };
  if (input.response) {
    const data = input.response;
    globalThis.responseCode = { code: data.status };
    globalThis.responseBody = typeof data.text === "string" ? data.text : JSON.stringify(data.body);
    globalThis.responseTime = data.duration;
    globalThis.responseHeaders = data.headers;
  }
  // tests["nom"] = condition : chaque affectation devient un test.
  globalThis.tests = new Proxy(
    {},
    {
      set(target, name, value) {
        target[name] = value;
        globalThis.test(String(name), () => {
          if (!value) throw new Error("condition fausse");
        });
        return true;
      },
    },
  );
})();
