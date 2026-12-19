import type { Firestore } from "firebase-admin/firestore";
import { recordFirestoreOps } from "./usage-tracker";

const INSTRUMENTED_FLAG = Symbol("adnInstrumentedFirestore");
const RAW_TARGET = Symbol("adnRawFirestoreTarget");

function unwrap<T>(arg: T): T {
  if (arg && typeof arg === "object" && RAW_TARGET in (arg as object)) {
    return (arg as unknown as Record<symbol, T>)[RAW_TARGET];
  }
  return arg;
}

function wrapWriteBatch<T extends object>(batch: T): T {
  let writes = 0;
  let deletes = 0;

  return new Proxy(batch, {
    get(target, prop, receiver) {
      const val = Reflect.get(target, prop, receiver);
      if (typeof val !== "function") return val;

      if (prop === "set" || prop === "create" || prop === "update") {
        return (...args: unknown[]) => {
          writes += 1;
          val.apply(target, args.map(unwrap));
          return receiver;
        };
      }
      if (prop === "delete") {
        return (...args: unknown[]) => {
          deletes += 1;
          val.apply(target, args.map(unwrap));
          return receiver;
        };
      }
      if (prop === "commit") {
        return async (...args: unknown[]) => {
          try {
            const res = await val.apply(target, args);
            recordFirestoreOps({ write: writes, delete: deletes });
            return res;
          } catch (err) {
            recordFirestoreOps({ failed: 1 });
            throw err;
          }
        };
      }
      return val.bind(target);
    },
  });
}

function wrapQuery<T extends object>(query: T): T {
  return new Proxy(query, {
    get(target, prop, receiver) {
      if (prop === RAW_TARGET) return target;
      const val = Reflect.get(target, prop, receiver);
      if (typeof val !== "function") return val;

      if (
        prop === "where" ||
        prop === "orderBy" ||
        prop === "limit" ||
        prop === "limitToLast" ||
        prop === "offset" ||
        prop === "select" ||
        prop === "startAt" ||
        prop === "startAfter" ||
        prop === "endAt" ||
        prop === "endBefore" ||
        prop === "doc" ||
        prop === "collection"
      ) {
        return (...args: unknown[]) => {
          const next = val.apply(target, args);
          if (next && typeof next === "object") {
            return prop === "doc" ? wrapDocRef(next) : wrapQuery(next);
          }
          return next;
        };
      }

      if (prop === "count" || prop === "aggregate") {
        return (...args: unknown[]) => {
          const agg = val.apply(target, args);
          if (agg && typeof agg === "object") {
            return new Proxy(agg, {
              get(aTarget, aProp, aRec) {
                const aVal = Reflect.get(aTarget, aProp, aRec);
                if (typeof aVal === "function" && aProp === "get") {
                  return async (...gArgs: unknown[]) => {
                    try {
                      const snap = await aVal.apply(aTarget, gArgs);
                      recordFirestoreOps({ read: 1 });
                      return snap;
                    } catch (err) {
                      recordFirestoreOps({ failed: 1 });
                      throw err;
                    }
                  };
                }
                return typeof aVal === "function" ? aVal.bind(aTarget) : aVal;
              },
            });
          }
          return agg;
        };
      }

      if (prop === "get") {
        return async (...args: unknown[]) => {
          try {
            const snap = (await val.apply(target, args)) as { size?: number };
            const count = typeof snap?.size === "number" ? Math.max(1, snap.size) : 1;
            recordFirestoreOps({ read: count });
            return snap;
          } catch (err) {
            recordFirestoreOps({ failed: 1 });
            throw err;
          }
        };
      }

      return val.bind(target);
    },
  });
}

function wrapDocRef<T extends object>(docRef: T): T {
  return new Proxy(docRef, {
    get(target, prop, receiver) {
      if (prop === RAW_TARGET) return target;
      const val = Reflect.get(target, prop, receiver);
      if (typeof val !== "function") return val;

      if (prop === "collection") {
        return (...args: unknown[]) => wrapQuery(val.apply(target, args));
      }
      if (prop === "get") {
        return async (...args: unknown[]) => {
          try {
            const snap = await val.apply(target, args);
            recordFirestoreOps({ read: 1 });
            return snap;
          } catch (err) {
            recordFirestoreOps({ failed: 1 });
            throw err;
          }
        };
      }
      if (prop === "set" || prop === "create" || prop === "update") {
        return async (...args: unknown[]) => {
          try {
            const res = await val.apply(target, args);
            recordFirestoreOps({ write: 1 });
            return res;
          } catch (err) {
            recordFirestoreOps({ failed: 1 });
            throw err;
          }
        };
      }
      if (prop === "delete") {
        return async (...args: unknown[]) => {
          try {
            const res = await val.apply(target, args);
            recordFirestoreOps({ delete: 1 });
            return res;
          } catch (err) {
            recordFirestoreOps({ failed: 1 });
            throw err;
          }
        };
      }

      return val.bind(target);
    },
  });
}

export function instrumentFirestore(db: Firestore): Firestore {
  const flagged = db as unknown as Record<symbol, boolean>;
  if (flagged[INSTRUMENTED_FLAG]) return db;

  const proxied = new Proxy(db, {
    get(target, prop, receiver) {
      if (prop === INSTRUMENTED_FLAG) return true;
      const val = Reflect.get(target, prop, receiver);
      if (typeof val !== "function") return val;

      if (prop === "collection" || prop === "collectionGroup") {
        return (...args: unknown[]) => wrapQuery(val.apply(target, args));
      }
      if (prop === "doc") {
        return (...args: unknown[]) => wrapDocRef(val.apply(target, args));
      }
      if (prop === "getAll") {
        return async (...args: unknown[]) => {
          try {
            const snaps = (await val.apply(target, args.map(unwrap))) as unknown[];
            recordFirestoreOps({ read: Math.max(1, snaps.length) });
            return snaps;
          } catch (err) {
            recordFirestoreOps({ failed: 1 });
            throw err;
          }
        };
      }
      if (prop === "batch") {
        return (...args: unknown[]) => wrapWriteBatch(val.apply(target, args));
      }
      if (prop === "runTransaction") {
        return async (
          updateFunction: (tx: FirebaseFirestore.Transaction) => Promise<unknown>,
          transactionOptions?: Parameters<Firestore["runTransaction"]>[1],
        ) => {
          let txReads = 0;
          let txWrites = 0;
          let txDeletes = 0;

          try {
            const result = await target.runTransaction(async (tx) => {
              // Reset per attempt so Firestore transaction retries do not double count
              txReads = 0;
              txWrites = 0;
              txDeletes = 0;

              const wrappedTx = new Proxy(tx, {
                get(txTarget, txProp, txRec) {
                  const txVal = Reflect.get(txTarget, txProp, txRec);
                  if (typeof txVal !== "function") return txVal;

                  if (txProp === "get" || txProp === "getAll") {
                    return async (...gArgs: unknown[]) => {
                      const res = (await txVal.apply(txTarget, gArgs.map(unwrap))) as
                        | { size?: number }
                        | unknown[];
                      if (Array.isArray(res)) txReads += Math.max(1, res.length);
                      else if (res && typeof (res as { size?: number }).size === "number") {
                        txReads += Math.max(1, (res as { size: number }).size);
                      } else {
                        txReads += 1;
                      }
                      return res;
                    };
                  }
                  if (txProp === "set" || txProp === "create" || txProp === "update") {
                    return (...wArgs: unknown[]) => {
                      txWrites += 1;
                      txVal.apply(txTarget, wArgs.map(unwrap));
                      return txRec;
                    };
                  }
                  if (txProp === "delete") {
                    return (...dArgs: unknown[]) => {
                      txDeletes += 1;
                      txVal.apply(txTarget, dArgs.map(unwrap));
                      return txRec;
                    };
                  }
                  return txVal.bind(txTarget);
                },
              });

              return updateFunction(wrappedTx);
            }, transactionOptions);

            recordFirestoreOps({ read: txReads, write: txWrites, delete: txDeletes });
            return result;
          } catch (err) {
            recordFirestoreOps({ failed: 1 });
            throw err;
          }
        };
      }

      return val.bind(target);
    },
  });

  return proxied;
}
