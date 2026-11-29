/* eslint-disable */
// @ts-nocheck
/*! Nakidka core (md_design v0.16.5, https://github.com/crimsongoldteam/md_design), MIT License, (c) 2025 Zherebtsov Nikita.
 * Built for Aftertime: parser + model + formatter + exporter, no Monaco; patch ukrainian-letters.patch. See README.md. */
var il = Object.defineProperty;
var sl = (n, e, t) => e in n ? il(n, e, { enumerable: !0, configurable: !0, writable: !0, value: t }) : n[e] = t;
var c = (n, e, t) => sl(n, typeof e != "symbol" ? e + "" : e, t);
var Ko = typeof globalThis < "u" ? globalThis : typeof window < "u" ? window : typeof global < "u" ? global : typeof self < "u" ? self : {}, Vo = {};
/*! *****************************************************************************
Copyright (C) Microsoft. All rights reserved.
Licensed under the Apache License, Version 2.0 (the "License"); you may not use
this file except in compliance with the License. You may obtain a copy of the
License at http://www.apache.org/licenses/LICENSE-2.0

THIS CODE IS PROVIDED ON AN *AS IS* BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
KIND, EITHER EXPRESS OR IMPLIED, INCLUDING WITHOUT LIMITATION ANY IMPLIED
WARRANTIES OR CONDITIONS OF TITLE, FITNESS FOR A PARTICULAR PURPOSE,
MERCHANTABLITY OR NON-INFRINGEMENT.

See the Apache Version 2.0 License for specific language governing permissions
and limitations under the License.
***************************************************************************** */
var zo;
function ol() {
  if (zo) return Vo;
  zo = 1;
  var n;
  return function(e) {
    (function(t) {
      var r = typeof globalThis == "object" ? globalThis : typeof Ko == "object" ? Ko : typeof self == "object" ? self : typeof this == "object" ? this : u(), i = s(e);
      typeof r.Reflect < "u" && (i = s(r.Reflect, i)), t(i, r), typeof r.Reflect > "u" && (r.Reflect = e);
      function s(l, h) {
        return function(d, f) {
          Object.defineProperty(l, d, { configurable: !0, writable: !0, value: f }), h && h(d, f);
        };
      }
      function o() {
        try {
          return Function("return this;")();
        } catch {
        }
      }
      function a() {
        try {
          return (0, eval)("(function() { return this; })()");
        } catch {
        }
      }
      function u() {
        return o() || a();
      }
    })(function(t, r) {
      var i = Object.prototype.hasOwnProperty, s = typeof Symbol == "function", o = s && typeof Symbol.toPrimitive < "u" ? Symbol.toPrimitive : "@@toPrimitive", a = s && typeof Symbol.iterator < "u" ? Symbol.iterator : "@@iterator", u = typeof Object.create == "function", l = { __proto__: [] } instanceof Array, h = !u && !l, d = {
        // create an object in dictionary mode (a.k.a. "slow" mode in v8)
        create: u ? function() {
          return cs(/* @__PURE__ */ Object.create(null));
        } : l ? function() {
          return cs({ __proto__: null });
        } : function() {
          return cs({});
        },
        has: h ? function(p, m) {
          return i.call(p, m);
        } : function(p, m) {
          return m in p;
        },
        get: h ? function(p, m) {
          return i.call(p, m) ? p[m] : void 0;
        } : function(p, m) {
          return p[m];
        }
      }, f = Object.getPrototypeOf(Function), A = typeof Map == "function" && typeof Map.prototype.entries == "function" ? Map : Jc(), w = typeof Set == "function" && typeof Set.prototype.entries == "function" ? Set : el(), N = typeof WeakMap == "function" ? WeakMap : tl(), y = s ? Symbol.for("@reflect-metadata:registry") : void 0, T = Xc(), C = Qc(T);
      function E(p, m, g, b) {
        if (M(g)) {
          if (!Ze(p))
            throw new TypeError();
          if (!Nn(m))
            throw new TypeError();
          return Wt(p, m);
        } else {
          if (!Ze(p))
            throw new TypeError();
          if (!j(m))
            throw new TypeError();
          if (!j(b) && !M(b) && !Oe(b))
            throw new TypeError();
          return Oe(b) && (b = void 0), g = Ce(g), St(p, m, g, b);
        }
      }
      t("decorate", E);
      function I(p, m) {
        function g(b, k) {
          if (!j(b))
            throw new TypeError();
          if (!M(k) && !oi(k))
            throw new TypeError();
          Yt(p, m, b, k);
        }
        return g;
      }
      t("metadata", I);
      function P(p, m, g, b) {
        if (!j(g))
          throw new TypeError();
        return M(b) || (b = Ce(b)), Yt(p, m, g, b);
      }
      t("defineMetadata", P);
      function Y(p, m, g) {
        if (!j(m))
          throw new TypeError();
        return M(g) || (g = Ce(g)), Pe(p, m, g);
      }
      t("hasMetadata", Y);
      function Ee(p, m, g) {
        if (!j(m))
          throw new TypeError();
        return M(g) || (g = Ce(g)), z(p, m, g);
      }
      t("hasOwnMetadata", Ee);
      function J(p, m, g) {
        if (!j(m))
          throw new TypeError();
        return M(g) || (g = Ce(g)), Le(p, m, g);
      }
      t("getMetadata", J);
      function Lt(p, m, g) {
        if (!j(m))
          throw new TypeError();
        return M(g) || (g = Ce(g)), mr(p, m, g);
      }
      t("getOwnMetadata", Lt);
      function Ve(p, m) {
        if (!j(p))
          throw new TypeError();
        return M(m) || (m = Ce(m)), gr(p, m);
      }
      t("getMetadataKeys", Ve);
      function Ct(p, m) {
        if (!j(p))
          throw new TypeError();
        return M(m) || (m = Ce(m)), yr(p, m);
      }
      t("getOwnMetadataKeys", Ct);
      function Rn(p, m, g) {
        if (!j(m))
          throw new TypeError();
        if (M(g) || (g = Ce(g)), !j(m))
          throw new TypeError();
        M(g) || (g = Ce(g));
        var b = Tr(
          m,
          g,
          /*Create*/
          !1
        );
        return M(b) ? !1 : b.OrdinaryDeleteMetadata(p, m, g);
      }
      t("deleteMetadata", Rn);
      function Wt(p, m) {
        for (var g = p.length - 1; g >= 0; --g) {
          var b = p[g], k = b(m);
          if (!M(k) && !Oe(k)) {
            if (!Nn(k))
              throw new TypeError();
            m = k;
          }
        }
        return m;
      }
      function St(p, m, g, b) {
        for (var k = p.length - 1; k >= 0; --k) {
          var de = p[k], Ae = de(m, g, b);
          if (!M(Ae) && !Oe(Ae)) {
            if (!j(Ae))
              throw new TypeError();
            b = Ae;
          }
        }
        return b;
      }
      function Pe(p, m, g) {
        var b = z(p, m, g);
        if (b)
          return !0;
        var k = us(m);
        return Oe(k) ? !1 : Pe(p, k, g);
      }
      function z(p, m, g) {
        var b = Tr(
          m,
          g,
          /*Create*/
          !1
        );
        return M(b) ? !1 : Se(b.OrdinaryHasOwnMetadata(p, m, g));
      }
      function Le(p, m, g) {
        var b = z(p, m, g);
        if (b)
          return mr(p, m, g);
        var k = us(m);
        if (!Oe(k))
          return Le(p, k, g);
      }
      function mr(p, m, g) {
        var b = Tr(
          m,
          g,
          /*Create*/
          !1
        );
        if (!M(b))
          return b.OrdinaryGetOwnMetadata(p, m, g);
      }
      function Yt(p, m, g, b) {
        var k = Tr(
          g,
          b,
          /*Create*/
          !0
        );
        k.OrdinaryDefineOwnMetadata(p, m, g, b);
      }
      function gr(p, m) {
        var g = yr(p, m), b = us(p);
        if (b === null)
          return g;
        var k = gr(b, m);
        if (k.length <= 0)
          return g;
        if (g.length <= 0)
          return k;
        for (var de = new w(), Ae = [], G = 0, v = g; G < v.length; G++) {
          var _ = v[G], x = de.has(_);
          x || (de.add(_), Ae.push(_));
        }
        for (var R = 0, W = k; R < W.length; R++) {
          var _ = W[R], x = de.has(_);
          x || (de.add(_), Ae.push(_));
        }
        return Ae;
      }
      function yr(p, m) {
        var g = Tr(
          p,
          m,
          /*create*/
          !1
        );
        return g ? g.OrdinaryOwnMetadataKeys(p, m) : [];
      }
      function ii(p) {
        if (p === null)
          return 1;
        switch (typeof p) {
          case "undefined":
            return 0;
          case "boolean":
            return 2;
          case "string":
            return 3;
          case "symbol":
            return 4;
          case "number":
            return 5;
          case "object":
            return p === null ? 1 : 6;
          default:
            return 6;
        }
      }
      function M(p) {
        return p === void 0;
      }
      function Oe(p) {
        return p === null;
      }
      function si(p) {
        return typeof p == "symbol";
      }
      function j(p) {
        return typeof p == "object" ? p !== null : typeof p == "function";
      }
      function He(p, m) {
        switch (ii(p)) {
          case 0:
            return p;
          case 1:
            return p;
          case 2:
            return p;
          case 3:
            return p;
          case 4:
            return p;
          case 5:
            return p;
        }
        var g = "string", b = $o(p, o);
        if (b !== void 0) {
          var k = b.call(p, g);
          if (j(k))
            throw new TypeError();
          return k;
        }
        return Kt(p);
      }
      function Kt(p, m) {
        var g, b, k;
        {
          var de = p.toString;
          if (Je(de)) {
            var b = de.call(p);
            if (!j(b))
              return b;
          }
          var g = p.valueOf;
          if (Je(g)) {
            var b = g.call(p);
            if (!j(b))
              return b;
          }
        }
        throw new TypeError();
      }
      function Se(p) {
        return !!p;
      }
      function ut(p) {
        return "" + p;
      }
      function Ce(p) {
        var m = He(p);
        return si(m) ? m : ut(m);
      }
      function Ze(p) {
        return Array.isArray ? Array.isArray(p) : p instanceof Object ? p instanceof Array : Object.prototype.toString.call(p) === "[object Array]";
      }
      function Je(p) {
        return typeof p == "function";
      }
      function Nn(p) {
        return typeof p == "function";
      }
      function oi(p) {
        switch (ii(p)) {
          case 3:
            return !0;
          case 4:
            return !0;
          default:
            return !1;
        }
      }
      function as(p, m) {
        return p === m || p !== p && m !== m;
      }
      function $o(p, m) {
        var g = p[m];
        if (g != null) {
          if (!Je(g))
            throw new TypeError();
          return g;
        }
      }
      function Go(p) {
        var m = $o(p, a);
        if (!Je(m))
          throw new TypeError();
        var g = m.call(p);
        if (!j(g))
          throw new TypeError();
        return g;
      }
      function Ho(p) {
        return p.value;
      }
      function jo(p) {
        var m = p.next();
        return m.done ? !1 : m;
      }
      function Wo(p) {
        var m = p.return;
        m && m.call(p);
      }
      function us(p) {
        var m = Object.getPrototypeOf(p);
        if (typeof p != "function" || p === f || m !== f)
          return m;
        var g = p.prototype, b = g && Object.getPrototypeOf(g);
        if (b == null || b === Object.prototype)
          return m;
        var k = b.constructor;
        return typeof k != "function" || k === p ? m : k;
      }
      function qc() {
        var p;
        !M(y) && typeof r.Reflect < "u" && !(y in r.Reflect) && typeof r.Reflect.defineMetadata == "function" && (p = Zc(r.Reflect));
        var m, g, b, k = new N(), de = {
          registerProvider: Ae,
          getProvider: v,
          setProvider: x
        };
        return de;
        function Ae(R) {
          if (!Object.isExtensible(de))
            throw new Error("Cannot add provider to a frozen registry.");
          switch (!0) {
            case p === R:
              break;
            case M(m):
              m = R;
              break;
            case m === R:
              break;
            case M(g):
              g = R;
              break;
            case g === R:
              break;
            default:
              b === void 0 && (b = new w()), b.add(R);
              break;
          }
        }
        function G(R, W) {
          if (!M(m)) {
            if (m.isProviderFor(R, W))
              return m;
            if (!M(g)) {
              if (g.isProviderFor(R, W))
                return m;
              if (!M(b))
                for (var ne = Go(b); ; ) {
                  var fe = jo(ne);
                  if (!fe)
                    return;
                  var ct = Ho(fe);
                  if (ct.isProviderFor(R, W))
                    return Wo(ne), ct;
                }
            }
          }
          if (!M(p) && p.isProviderFor(R, W))
            return p;
        }
        function v(R, W) {
          var ne = k.get(R), fe;
          return M(ne) || (fe = ne.get(W)), M(fe) && (fe = G(R, W), M(fe) || (M(ne) && (ne = new A(), k.set(R, ne)), ne.set(W, fe))), fe;
        }
        function _(R) {
          if (M(R))
            throw new TypeError();
          return m === R || g === R || !M(b) && b.has(R);
        }
        function x(R, W, ne) {
          if (!_(ne))
            throw new Error("Metadata provider not registered.");
          var fe = v(R, W);
          if (fe !== ne) {
            if (!M(fe))
              return !1;
            var ct = k.get(R);
            M(ct) && (ct = new A(), k.set(R, ct)), ct.set(W, ne);
          }
          return !0;
        }
      }
      function Xc() {
        var p;
        return !M(y) && j(r.Reflect) && Object.isExtensible(r.Reflect) && (p = r.Reflect[y]), M(p) && (p = qc()), !M(y) && j(r.Reflect) && Object.isExtensible(r.Reflect) && Object.defineProperty(r.Reflect, y, {
          enumerable: !1,
          configurable: !1,
          writable: !1,
          value: p
        }), p;
      }
      function Qc(p) {
        var m = new N(), g = {
          isProviderFor: function(_, x) {
            var R = m.get(_);
            return M(R) ? !1 : R.has(x);
          },
          OrdinaryDefineOwnMetadata: Ae,
          OrdinaryHasOwnMetadata: k,
          OrdinaryGetOwnMetadata: de,
          OrdinaryOwnMetadataKeys: G,
          OrdinaryDeleteMetadata: v
        };
        return T.registerProvider(g), g;
        function b(_, x, R) {
          var W = m.get(_), ne = !1;
          if (M(W)) {
            if (!R)
              return;
            W = new A(), m.set(_, W), ne = !0;
          }
          var fe = W.get(x);
          if (M(fe)) {
            if (!R)
              return;
            if (fe = new A(), W.set(x, fe), !p.setProvider(_, x, g))
              throw W.delete(x), ne && m.delete(_), new Error("Wrong provider for target.");
          }
          return fe;
        }
        function k(_, x, R) {
          var W = b(
            x,
            R,
            /*Create*/
            !1
          );
          return M(W) ? !1 : Se(W.has(_));
        }
        function de(_, x, R) {
          var W = b(
            x,
            R,
            /*Create*/
            !1
          );
          if (!M(W))
            return W.get(_);
        }
        function Ae(_, x, R, W) {
          var ne = b(
            R,
            W,
            /*Create*/
            !0
          );
          ne.set(_, x);
        }
        function G(_, x) {
          var R = [], W = b(
            _,
            x,
            /*Create*/
            !1
          );
          if (M(W))
            return R;
          for (var ne = W.keys(), fe = Go(ne), ct = 0; ; ) {
            var Yo = jo(fe);
            if (!Yo)
              return R.length = ct, R;
            var nl = Ho(Yo);
            try {
              R[ct] = nl;
            } catch (rl) {
              try {
                Wo(fe);
              } finally {
                throw rl;
              }
            }
            ct++;
          }
        }
        function v(_, x, R) {
          var W = b(
            x,
            R,
            /*Create*/
            !1
          );
          if (M(W) || !W.delete(_))
            return !1;
          if (W.size === 0) {
            var ne = m.get(x);
            M(ne) || (ne.delete(R), ne.size === 0 && m.delete(ne));
          }
          return !0;
        }
      }
      function Zc(p) {
        var m = p.defineMetadata, g = p.hasOwnMetadata, b = p.getOwnMetadata, k = p.getOwnMetadataKeys, de = p.deleteMetadata, Ae = new N(), G = {
          isProviderFor: function(v, _) {
            var x = Ae.get(v);
            return !M(x) && x.has(_) ? !0 : k(v, _).length ? (M(x) && (x = new w(), Ae.set(v, x)), x.add(_), !0) : !1;
          },
          OrdinaryDefineOwnMetadata: m,
          OrdinaryHasOwnMetadata: g,
          OrdinaryGetOwnMetadata: b,
          OrdinaryOwnMetadataKeys: k,
          OrdinaryDeleteMetadata: de
        };
        return G;
      }
      function Tr(p, m, g) {
        var b = T.getProvider(p, m);
        if (!M(b))
          return b;
        if (g) {
          if (T.setProvider(p, m, C))
            return C;
          throw new Error("Illegal state.");
        }
      }
      function Jc() {
        var p = {}, m = [], g = (
          /** @class */
          function() {
            function G(v, _, x) {
              this._index = 0, this._keys = v, this._values = _, this._selector = x;
            }
            return G.prototype["@@iterator"] = function() {
              return this;
            }, G.prototype[a] = function() {
              return this;
            }, G.prototype.next = function() {
              var v = this._index;
              if (v >= 0 && v < this._keys.length) {
                var _ = this._selector(this._keys[v], this._values[v]);
                return v + 1 >= this._keys.length ? (this._index = -1, this._keys = m, this._values = m) : this._index++, { value: _, done: !1 };
              }
              return { value: void 0, done: !0 };
            }, G.prototype.throw = function(v) {
              throw this._index >= 0 && (this._index = -1, this._keys = m, this._values = m), v;
            }, G.prototype.return = function(v) {
              return this._index >= 0 && (this._index = -1, this._keys = m, this._values = m), { value: v, done: !0 };
            }, G;
          }()
        ), b = (
          /** @class */
          function() {
            function G() {
              this._keys = [], this._values = [], this._cacheKey = p, this._cacheIndex = -2;
            }
            return Object.defineProperty(G.prototype, "size", {
              get: function() {
                return this._keys.length;
              },
              enumerable: !0,
              configurable: !0
            }), G.prototype.has = function(v) {
              return this._find(
                v,
                /*insert*/
                !1
              ) >= 0;
            }, G.prototype.get = function(v) {
              var _ = this._find(
                v,
                /*insert*/
                !1
              );
              return _ >= 0 ? this._values[_] : void 0;
            }, G.prototype.set = function(v, _) {
              var x = this._find(
                v,
                /*insert*/
                !0
              );
              return this._values[x] = _, this;
            }, G.prototype.delete = function(v) {
              var _ = this._find(
                v,
                /*insert*/
                !1
              );
              if (_ >= 0) {
                for (var x = this._keys.length, R = _ + 1; R < x; R++)
                  this._keys[R - 1] = this._keys[R], this._values[R - 1] = this._values[R];
                return this._keys.length--, this._values.length--, as(v, this._cacheKey) && (this._cacheKey = p, this._cacheIndex = -2), !0;
              }
              return !1;
            }, G.prototype.clear = function() {
              this._keys.length = 0, this._values.length = 0, this._cacheKey = p, this._cacheIndex = -2;
            }, G.prototype.keys = function() {
              return new g(this._keys, this._values, k);
            }, G.prototype.values = function() {
              return new g(this._keys, this._values, de);
            }, G.prototype.entries = function() {
              return new g(this._keys, this._values, Ae);
            }, G.prototype["@@iterator"] = function() {
              return this.entries();
            }, G.prototype[a] = function() {
              return this.entries();
            }, G.prototype._find = function(v, _) {
              if (!as(this._cacheKey, v)) {
                this._cacheIndex = -1;
                for (var x = 0; x < this._keys.length; x++)
                  if (as(this._keys[x], v)) {
                    this._cacheIndex = x;
                    break;
                  }
              }
              return this._cacheIndex < 0 && _ && (this._cacheIndex = this._keys.length, this._keys.push(v), this._values.push(void 0)), this._cacheIndex;
            }, G;
          }()
        );
        return b;
        function k(G, v) {
          return G;
        }
        function de(G, v) {
          return v;
        }
        function Ae(G, v) {
          return [G, v];
        }
      }
      function el() {
        var p = (
          /** @class */
          function() {
            function m() {
              this._map = new A();
            }
            return Object.defineProperty(m.prototype, "size", {
              get: function() {
                return this._map.size;
              },
              enumerable: !0,
              configurable: !0
            }), m.prototype.has = function(g) {
              return this._map.has(g);
            }, m.prototype.add = function(g) {
              return this._map.set(g, g), this;
            }, m.prototype.delete = function(g) {
              return this._map.delete(g);
            }, m.prototype.clear = function() {
              this._map.clear();
            }, m.prototype.keys = function() {
              return this._map.keys();
            }, m.prototype.values = function() {
              return this._map.keys();
            }, m.prototype.entries = function() {
              return this._map.entries();
            }, m.prototype["@@iterator"] = function() {
              return this.keys();
            }, m.prototype[a] = function() {
              return this.keys();
            }, m;
          }()
        );
        return p;
      }
      function tl() {
        var p = 16, m = d.create(), g = b();
        return (
          /** @class */
          function() {
            function v() {
              this._key = b();
            }
            return v.prototype.has = function(_) {
              var x = k(
                _,
                /*create*/
                !1
              );
              return x !== void 0 ? d.has(x, this._key) : !1;
            }, v.prototype.get = function(_) {
              var x = k(
                _,
                /*create*/
                !1
              );
              return x !== void 0 ? d.get(x, this._key) : void 0;
            }, v.prototype.set = function(_, x) {
              var R = k(
                _,
                /*create*/
                !0
              );
              return R[this._key] = x, this;
            }, v.prototype.delete = function(_) {
              var x = k(
                _,
                /*create*/
                !1
              );
              return x !== void 0 ? delete x[this._key] : !1;
            }, v.prototype.clear = function() {
              this._key = b();
            }, v;
          }()
        );
        function b() {
          var v;
          do
            v = "@@WeakMap@@" + G();
          while (d.has(m, v));
          return m[v] = !0, v;
        }
        function k(v, _) {
          if (!i.call(v, g)) {
            if (!_)
              return;
            Object.defineProperty(v, g, { value: d.create() });
          }
          return v[g];
        }
        function de(v, _) {
          for (var x = 0; x < _; ++x)
            v[x] = Math.random() * 255 | 0;
          return v;
        }
        function Ae(v) {
          if (typeof Uint8Array == "function") {
            var _ = new Uint8Array(v);
            return typeof crypto < "u" ? crypto.getRandomValues(_) : typeof msCrypto < "u" ? msCrypto.getRandomValues(_) : de(_, v), _;
          }
          return de(new Array(v), v);
        }
        function G() {
          var v = Ae(p);
          v[6] = v[6] & 79 | 64, v[8] = v[8] & 191 | 128;
          for (var _ = "", x = 0; x < p; ++x) {
            var R = v[x];
            (x === 4 || x === 6 || x === 8) && (_ += "-"), R < 16 && (_ += "0"), _ += R.toString(16).toLowerCase();
          }
          return _;
        }
      }
      function cs(p) {
        return p.__ = void 0, delete p.__, p;
      }
    });
  }(n || (n = {})), Vo;
}
ol();
var B;
(function(n) {
  n[n.PLAIN_TO_CLASS = 0] = "PLAIN_TO_CLASS", n[n.CLASS_TO_PLAIN = 1] = "CLASS_TO_PLAIN", n[n.CLASS_TO_CLASS = 2] = "CLASS_TO_CLASS";
})(B || (B = {}));
var al = (
  /** @class */
  function() {
    function n() {
      this._typeMetadatas = /* @__PURE__ */ new Map(), this._transformMetadatas = /* @__PURE__ */ new Map(), this._exposeMetadatas = /* @__PURE__ */ new Map(), this._excludeMetadatas = /* @__PURE__ */ new Map(), this._ancestorsMap = /* @__PURE__ */ new Map();
    }
    return n.prototype.addTypeMetadata = function(e) {
      this._typeMetadatas.has(e.target) || this._typeMetadatas.set(e.target, /* @__PURE__ */ new Map()), this._typeMetadatas.get(e.target).set(e.propertyName, e);
    }, n.prototype.addTransformMetadata = function(e) {
      this._transformMetadatas.has(e.target) || this._transformMetadatas.set(e.target, /* @__PURE__ */ new Map()), this._transformMetadatas.get(e.target).has(e.propertyName) || this._transformMetadatas.get(e.target).set(e.propertyName, []), this._transformMetadatas.get(e.target).get(e.propertyName).push(e);
    }, n.prototype.addExposeMetadata = function(e) {
      this._exposeMetadatas.has(e.target) || this._exposeMetadatas.set(e.target, /* @__PURE__ */ new Map()), this._exposeMetadatas.get(e.target).set(e.propertyName, e);
    }, n.prototype.addExcludeMetadata = function(e) {
      this._excludeMetadatas.has(e.target) || this._excludeMetadatas.set(e.target, /* @__PURE__ */ new Map()), this._excludeMetadatas.get(e.target).set(e.propertyName, e);
    }, n.prototype.findTransformMetadatas = function(e, t, r) {
      return this.findMetadatas(this._transformMetadatas, e, t).filter(function(i) {
        return !i.options || i.options.toClassOnly === !0 && i.options.toPlainOnly === !0 ? !0 : i.options.toClassOnly === !0 ? r === B.CLASS_TO_CLASS || r === B.PLAIN_TO_CLASS : i.options.toPlainOnly === !0 ? r === B.CLASS_TO_PLAIN : !0;
      });
    }, n.prototype.findExcludeMetadata = function(e, t) {
      return this.findMetadata(this._excludeMetadatas, e, t);
    }, n.prototype.findExposeMetadata = function(e, t) {
      return this.findMetadata(this._exposeMetadatas, e, t);
    }, n.prototype.findExposeMetadataByCustomName = function(e, t) {
      return this.getExposedMetadatas(e).find(function(r) {
        return r.options && r.options.name === t;
      });
    }, n.prototype.findTypeMetadata = function(e, t) {
      return this.findMetadata(this._typeMetadatas, e, t);
    }, n.prototype.getStrategy = function(e) {
      var t = this._excludeMetadatas.get(e), r = t && t.get(void 0), i = this._exposeMetadatas.get(e), s = i && i.get(void 0);
      return r && s || !r && !s ? "none" : r ? "excludeAll" : "exposeAll";
    }, n.prototype.getExposedMetadatas = function(e) {
      return this.getMetadata(this._exposeMetadatas, e);
    }, n.prototype.getExcludedMetadatas = function(e) {
      return this.getMetadata(this._excludeMetadatas, e);
    }, n.prototype.getExposedProperties = function(e, t) {
      return this.getExposedMetadatas(e).filter(function(r) {
        return !r.options || r.options.toClassOnly === !0 && r.options.toPlainOnly === !0 ? !0 : r.options.toClassOnly === !0 ? t === B.CLASS_TO_CLASS || t === B.PLAIN_TO_CLASS : r.options.toPlainOnly === !0 ? t === B.CLASS_TO_PLAIN : !0;
      }).map(function(r) {
        return r.propertyName;
      });
    }, n.prototype.getExcludedProperties = function(e, t) {
      return this.getExcludedMetadatas(e).filter(function(r) {
        return !r.options || r.options.toClassOnly === !0 && r.options.toPlainOnly === !0 ? !0 : r.options.toClassOnly === !0 ? t === B.CLASS_TO_CLASS || t === B.PLAIN_TO_CLASS : r.options.toPlainOnly === !0 ? t === B.CLASS_TO_PLAIN : !0;
      }).map(function(r) {
        return r.propertyName;
      });
    }, n.prototype.clear = function() {
      this._typeMetadatas.clear(), this._exposeMetadatas.clear(), this._excludeMetadatas.clear(), this._ancestorsMap.clear();
    }, n.prototype.getMetadata = function(e, t) {
      var r = e.get(t), i;
      r && (i = Array.from(r.values()).filter(function(d) {
        return d.propertyName !== void 0;
      }));
      for (var s = [], o = 0, a = this.getAncestors(t); o < a.length; o++) {
        var u = a[o], l = e.get(u);
        if (l) {
          var h = Array.from(l.values()).filter(function(d) {
            return d.propertyName !== void 0;
          });
          s.push.apply(s, h);
        }
      }
      return s.concat(i || []);
    }, n.prototype.findMetadata = function(e, t, r) {
      var i = e.get(t);
      if (i) {
        var s = i.get(r);
        if (s)
          return s;
      }
      for (var o = 0, a = this.getAncestors(t); o < a.length; o++) {
        var u = a[o], l = e.get(u);
        if (l) {
          var h = l.get(r);
          if (h)
            return h;
        }
      }
    }, n.prototype.findMetadatas = function(e, t, r) {
      var i = e.get(t), s;
      i && (s = i.get(r));
      for (var o = [], a = 0, u = this.getAncestors(t); a < u.length; a++) {
        var l = u[a], h = e.get(l);
        h && h.has(r) && o.push.apply(o, h.get(r));
      }
      return o.slice().reverse().concat((s || []).slice().reverse());
    }, n.prototype.getAncestors = function(e) {
      if (!e)
        return [];
      if (!this._ancestorsMap.has(e)) {
        for (var t = [], r = Object.getPrototypeOf(e.prototype.constructor); typeof r.prototype < "u"; r = Object.getPrototypeOf(r.prototype.constructor))
          t.push(r);
        this._ancestorsMap.set(e, t);
      }
      return this._ancestorsMap.get(e);
    }, n;
  }()
), _e = new al();
function ul() {
  if (typeof globalThis < "u")
    return globalThis;
  if (typeof global < "u")
    return global;
  if (typeof window < "u")
    return window;
  if (typeof self < "u")
    return self;
}
function cl(n) {
  return n !== null && typeof n == "object" && typeof n.then == "function";
}
var qo = function(n, e, t) {
  if (t || arguments.length === 2) for (var r = 0, i = e.length, s; r < i; r++)
    (s || !(r in e)) && (s || (s = Array.prototype.slice.call(e, 0, r)), s[r] = e[r]);
  return n.concat(s || Array.prototype.slice.call(e));
};
function ll(n) {
  var e = new n();
  return !(e instanceof Set) && !("push" in e) ? [] : e;
}
var Pn = (
  /** @class */
  function() {
    function n(e, t) {
      this.transformationType = e, this.options = t, this.recursionStack = /* @__PURE__ */ new Set();
    }
    return n.prototype.transform = function(e, t, r, i, s, o) {
      var a = this;
      if (o === void 0 && (o = 0), Array.isArray(t) || t instanceof Set) {
        var u = i && this.transformationType === B.PLAIN_TO_CLASS ? ll(i) : [];
        return t.forEach(function(y, T) {
          var C = e ? e[T] : void 0;
          if (!a.options.enableCircularCheck || !a.isCircular(y)) {
            var E = void 0;
            if (typeof r != "function" && r && r.options && r.options.discriminator && r.options.discriminator.property && r.options.discriminator.subTypes) {
              if (a.transformationType === B.PLAIN_TO_CLASS) {
                E = r.options.discriminator.subTypes.find(function(Ee) {
                  return Ee.name === y[r.options.discriminator.property];
                });
                var I = { newObject: u, object: y, property: void 0 }, P = r.typeFunction(I);
                E === void 0 ? E = P : E = E.value, r.options.keepDiscriminatorProperty || delete y[r.options.discriminator.property];
              }
              a.transformationType === B.CLASS_TO_CLASS && (E = y.constructor), a.transformationType === B.CLASS_TO_PLAIN && (y[r.options.discriminator.property] = r.options.discriminator.subTypes.find(function(Ee) {
                return Ee.value === y.constructor;
              }).name);
            } else
              E = r;
            var Y = a.transform(C, y, E, void 0, y instanceof Map, o + 1);
            u instanceof Set ? u.add(Y) : u.push(Y);
          } else a.transformationType === B.CLASS_TO_CLASS && (u instanceof Set ? u.add(y) : u.push(y));
        }), u;
      } else {
        if (r === String && !s)
          return t == null ? t : String(t);
        if (r === Number && !s)
          return t == null ? t : Number(t);
        if (r === Boolean && !s)
          return t == null ? t : !!t;
        if ((r === Date || t instanceof Date) && !s)
          return t instanceof Date ? new Date(t.valueOf()) : t == null ? t : new Date(t);
        if (ul().Buffer && (r === Buffer || t instanceof Buffer) && !s)
          return t == null ? t : Buffer.from(t);
        if (cl(t) && !s)
          return new Promise(function(y, T) {
            t.then(function(C) {
              return y(a.transform(void 0, C, r, void 0, void 0, o + 1));
            }, T);
          });
        if (!s && t !== null && typeof t == "object" && typeof t.then == "function")
          return t;
        if (typeof t == "object" && t !== null) {
          !r && t.constructor !== Object && (!Array.isArray(t) && t.constructor === Array || (r = t.constructor)), !r && e && (r = e.constructor), this.options.enableCircularCheck && this.recursionStack.add(t);
          var l = this.getKeys(r, t, s), h = e || {};
          !e && (this.transformationType === B.PLAIN_TO_CLASS || this.transformationType === B.CLASS_TO_CLASS) && (s ? h = /* @__PURE__ */ new Map() : r ? h = new r() : h = {});
          for (var d = function(y) {
            if (y === "__proto__" || y === "constructor")
              return "continue";
            var T = y, C = y, E = y;
            if (!f.options.ignoreDecorators && r) {
              if (f.transformationType === B.PLAIN_TO_CLASS) {
                var I = _e.findExposeMetadataByCustomName(r, y);
                I && (E = I.propertyName, C = I.propertyName);
              } else if (f.transformationType === B.CLASS_TO_PLAIN || f.transformationType === B.CLASS_TO_CLASS) {
                var I = _e.findExposeMetadata(r, y);
                I && I.options && I.options.name && (C = I.options.name);
              }
            }
            var P = void 0;
            f.transformationType === B.PLAIN_TO_CLASS ? P = t[T] : t instanceof Map ? P = t.get(T) : t[T] instanceof Function ? P = t[T]() : P = t[T];
            var Y = void 0, Ee = P instanceof Map;
            if (r && s)
              Y = r;
            else if (r) {
              var J = _e.findTypeMetadata(r, E);
              if (J) {
                var Lt = { newObject: h, object: t, property: E }, Ve = J.typeFunction ? J.typeFunction(Lt) : J.reflectedType;
                J.options && J.options.discriminator && J.options.discriminator.property && J.options.discriminator.subTypes ? t[T] instanceof Array ? Y = J : (f.transformationType === B.PLAIN_TO_CLASS && (Y = J.options.discriminator.subTypes.find(function(Le) {
                  if (P && P instanceof Object && J.options.discriminator.property in P)
                    return Le.name === P[J.options.discriminator.property];
                }), Y === void 0 ? Y = Ve : Y = Y.value, J.options.keepDiscriminatorProperty || P && P instanceof Object && J.options.discriminator.property in P && delete P[J.options.discriminator.property]), f.transformationType === B.CLASS_TO_CLASS && (Y = P.constructor), f.transformationType === B.CLASS_TO_PLAIN && P && (P[J.options.discriminator.property] = J.options.discriminator.subTypes.find(function(Le) {
                  return Le.value === P.constructor;
                }).name)) : Y = Ve, Ee = Ee || J.reflectedType === Map;
              } else if (f.options.targetMaps)
                f.options.targetMaps.filter(function(Le) {
                  return Le.target === r && !!Le.properties[E];
                }).forEach(function(Le) {
                  return Y = Le.properties[E];
                });
              else if (f.options.enableImplicitConversion && f.transformationType === B.PLAIN_TO_CLASS) {
                var Ct = Reflect.getMetadata("design:type", r.prototype, E);
                Ct && (Y = Ct);
              }
            }
            var Rn = Array.isArray(t[T]) ? f.getReflectedType(r, E) : void 0, Wt = e ? e[T] : void 0;
            if (h.constructor.prototype) {
              var St = Object.getOwnPropertyDescriptor(h.constructor.prototype, C);
              if ((f.transformationType === B.PLAIN_TO_CLASS || f.transformationType === B.CLASS_TO_CLASS) && // eslint-disable-next-line @typescript-eslint/unbound-method
              (St && !St.set || h[C] instanceof Function))
                return "continue";
            }
            if (!f.options.enableCircularCheck || !f.isCircular(P)) {
              var Pe = f.transformationType === B.PLAIN_TO_CLASS ? C : y, z = void 0;
              f.transformationType === B.CLASS_TO_PLAIN ? (z = t[Pe], z = f.applyCustomTransformations(z, r, Pe, t, f.transformationType), z = t[Pe] === z ? P : z, z = f.transform(Wt, z, Y, Rn, Ee, o + 1)) : P === void 0 && f.options.exposeDefaultValues ? z = h[C] : (z = f.transform(Wt, P, Y, Rn, Ee, o + 1), z = f.applyCustomTransformations(z, r, Pe, t, f.transformationType)), (z !== void 0 || f.options.exposeUnsetFields) && (h instanceof Map ? h.set(C, z) : h[C] = z);
            } else if (f.transformationType === B.CLASS_TO_CLASS) {
              var z = P;
              z = f.applyCustomTransformations(z, r, y, t, f.transformationType), (z !== void 0 || f.options.exposeUnsetFields) && (h instanceof Map ? h.set(C, z) : h[C] = z);
            }
          }, f = this, A = 0, w = l; A < w.length; A++) {
            var N = w[A];
            d(N);
          }
          return this.options.enableCircularCheck && this.recursionStack.delete(t), h;
        } else
          return t;
      }
    }, n.prototype.applyCustomTransformations = function(e, t, r, i, s) {
      var o = this, a = _e.findTransformMetadatas(t, r, this.transformationType);
      return this.options.version !== void 0 && (a = a.filter(function(u) {
        return u.options ? o.checkVersion(u.options.since, u.options.until) : !0;
      })), this.options.groups && this.options.groups.length ? a = a.filter(function(u) {
        return u.options ? o.checkGroups(u.options.groups) : !0;
      }) : a = a.filter(function(u) {
        return !u.options || !u.options.groups || !u.options.groups.length;
      }), a.forEach(function(u) {
        e = u.transformFn({ value: e, key: r, obj: i, type: s, options: o.options });
      }), e;
    }, n.prototype.isCircular = function(e) {
      return this.recursionStack.has(e);
    }, n.prototype.getReflectedType = function(e, t) {
      if (e) {
        var r = _e.findTypeMetadata(e, t);
        return r ? r.reflectedType : void 0;
      }
    }, n.prototype.getKeys = function(e, t, r) {
      var i = this, s = _e.getStrategy(e);
      s === "none" && (s = this.options.strategy || "exposeAll");
      var o = [];
      if ((s === "exposeAll" || r) && (t instanceof Map ? o = Array.from(t.keys()) : o = Object.keys(t)), r)
        return o;
      if (this.options.ignoreDecorators && this.options.excludeExtraneousValues && e) {
        var a = _e.getExposedProperties(e, this.transformationType), u = _e.getExcludedProperties(e, this.transformationType);
        o = qo(qo([], a, !0), u, !0);
      }
      if (!this.options.ignoreDecorators && e) {
        var a = _e.getExposedProperties(e, this.transformationType);
        this.transformationType === B.PLAIN_TO_CLASS && (a = a.map(function(d) {
          var f = _e.findExposeMetadata(e, d);
          return f && f.options && f.options.name ? f.options.name : d;
        })), this.options.excludeExtraneousValues ? o = a : o = o.concat(a);
        var l = _e.getExcludedProperties(e, this.transformationType);
        l.length > 0 && (o = o.filter(function(d) {
          return !l.includes(d);
        })), this.options.version !== void 0 && (o = o.filter(function(d) {
          var f = _e.findExposeMetadata(e, d);
          return !f || !f.options ? !0 : i.checkVersion(f.options.since, f.options.until);
        })), this.options.groups && this.options.groups.length ? o = o.filter(function(d) {
          var f = _e.findExposeMetadata(e, d);
          return !f || !f.options ? !0 : i.checkGroups(f.options.groups);
        }) : o = o.filter(function(d) {
          var f = _e.findExposeMetadata(e, d);
          return !f || !f.options || !f.options.groups || !f.options.groups.length;
        });
      }
      return this.options.excludePrefixes && this.options.excludePrefixes.length && (o = o.filter(function(h) {
        return i.options.excludePrefixes.every(function(d) {
          return h.substr(0, d.length) !== d;
        });
      })), o = o.filter(function(h, d, f) {
        return f.indexOf(h) === d;
      }), o;
    }, n.prototype.checkVersion = function(e, t) {
      var r = !0;
      return r && e && (r = this.options.version >= e), r && t && (r = this.options.version < t), r;
    }, n.prototype.checkGroups = function(e) {
      return e ? this.options.groups.some(function(t) {
        return e.includes(t);
      }) : !0;
    }, n;
  }()
), Ln = {
  enableCircularCheck: !1,
  enableImplicitConversion: !1,
  excludeExtraneousValues: !1,
  excludePrefixes: void 0,
  exposeDefaultValues: !1,
  exposeUnsetFields: !0,
  groups: void 0,
  ignoreDecorators: !1,
  strategy: void 0,
  targetMaps: void 0,
  version: void 0
}, je = function() {
  return je = Object.assign || function(n) {
    for (var e, t = 1, r = arguments.length; t < r; t++) {
      e = arguments[t];
      for (var i in e) Object.prototype.hasOwnProperty.call(e, i) && (n[i] = e[i]);
    }
    return n;
  }, je.apply(this, arguments);
}, hl = (
  /** @class */
  function() {
    function n() {
    }
    return n.prototype.instanceToPlain = function(e, t) {
      var r = new Pn(B.CLASS_TO_PLAIN, je(je({}, Ln), t));
      return r.transform(void 0, e, void 0, void 0, void 0, void 0);
    }, n.prototype.classToPlainFromExist = function(e, t, r) {
      var i = new Pn(B.CLASS_TO_PLAIN, je(je({}, Ln), r));
      return i.transform(t, e, void 0, void 0, void 0, void 0);
    }, n.prototype.plainToInstance = function(e, t, r) {
      var i = new Pn(B.PLAIN_TO_CLASS, je(je({}, Ln), r));
      return i.transform(void 0, t, e, void 0, void 0, void 0);
    }, n.prototype.plainToClassFromExist = function(e, t, r) {
      var i = new Pn(B.PLAIN_TO_CLASS, je(je({}, Ln), r));
      return i.transform(e, t, void 0, void 0, void 0, void 0);
    }, n.prototype.instanceToInstance = function(e, t) {
      var r = new Pn(B.CLASS_TO_CLASS, je(je({}, Ln), t));
      return r.transform(void 0, e, void 0, void 0, void 0, void 0);
    }, n.prototype.classToClassFromExist = function(e, t, r) {
      var i = new Pn(B.CLASS_TO_CLASS, je(je({}, Ln), r));
      return i.transform(t, e, void 0, void 0, void 0, void 0);
    }, n.prototype.serialize = function(e, t) {
      return JSON.stringify(this.instanceToPlain(e, t));
    }, n.prototype.deserialize = function(e, t, r) {
      var i = JSON.parse(t);
      return this.plainToInstance(e, i, r);
    }, n.prototype.deserializeArray = function(e, t, r) {
      var i = JSON.parse(t);
      return this.plainToInstance(e, i, r);
    }, n;
  }()
);
function dl(n) {
  return n === void 0 && (n = {}), function(e, t) {
    _e.addExcludeMetadata({
      target: e instanceof Function ? e : e.constructor,
      propertyName: t,
      options: n
    });
  };
}
function O(n) {
  return n === void 0 && (n = {}), function(e, t) {
    _e.addExposeMetadata({
      target: e instanceof Function ? e : e.constructor,
      propertyName: t,
      options: n
    });
  };
}
function mt(n, e) {
  return e === void 0 && (e = {}), function(t, r) {
    _e.addTransformMetadata({
      target: t.constructor,
      propertyName: r,
      transformFn: n,
      options: e
    });
  };
}
function ie(n, e) {
  return e === void 0 && (e = {}), function(t, r) {
    var i = Reflect.getMetadata("design:type", t, r);
    _e.addTypeMetadata({
      target: t.constructor,
      propertyName: r,
      reflectedType: i,
      typeFunction: n,
      options: e
    });
  };
}
var du = new hl();
function Xo(n, e) {
  return du.instanceToPlain(n, e);
}
function fl(n, e, t) {
  return du.plainToInstance(n, e, t);
}
var q = /* @__PURE__ */ ((n) => (n.Items = "items", n.Columns = "columns", n.Rows = "rows", n))(q || {}), lt = /* @__PURE__ */ ((n) => (n.Left = "Лево", n.Center = "Центр", n.Right = "Право", n))(lt || {}), De = /* @__PURE__ */ ((n) => (n.Time = "Время", n.Date = "Дата", n.DateTime = "ДатаВремя", n))(De || {}), pl = Object.defineProperty, An = (n, e, t, r) => {
  for (var i = void 0, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = o(e, t, i) || i);
  return i && pl(e, t, i), i;
};
class ge {
  constructor(e, t) {
    c(this, "types", []);
    c(this, "digits", 0);
    c(this, "fractionDigits", 0);
    c(this, "length", 0);
    c(this, "dateFractions", De.Date);
    c(this, "isNew", !1);
    c(this, "auto", !0);
    e && this.types.push(e), t && (this.isNew = t.isNew ?? !1, this.auto = t.auto ?? !0, this.digits = t.digits ?? 0, this.fractionDigits = t.fractionDigits ?? 0, this.length = t.length ?? 0, this.dateFractions = t.dateFractions ?? De.Date);
  }
  isEqual(e) {
    const t = [...this.types].sort((i, s) => i.localeCompare(s)), r = [...e.types].sort((i, s) => i.localeCompare(s));
    for (let i = 0; i < t.length; i++)
      if (t[i] !== r[i])
        return !1;
    return this.isNew === e.isNew && this.auto === e.auto && this.digits === e.digits && this.fractionDigits === e.fractionDigits && this.length === e.length && this.dateFractions === e.dateFractions;
  }
  isEmpty() {
    return this.types.length === 0;
  }
  isTable() {
    return this.types.length === 1 && (this.types[0] === "ТаблицаЗначений" || this.types[0] === "ДеревоЗначений");
  }
}
An([
  O({ name: "Типы" })
], ge.prototype, "types");
An([
  O({ name: "ДлинаЧисла" })
], ge.prototype, "digits");
An([
  O({ name: "ТочностьЧисла" })
], ge.prototype, "fractionDigits");
An([
  O({ name: "ДлинаСтроки" })
], ge.prototype, "length");
An([
  O({ name: "ЧастиДаты" })
], ge.prototype, "dateFractions");
An([
  O({ name: "ЭтоНовый" })
], ge.prototype, "isNew");
An([
  O({ name: "Авто" })
], ge.prototype, "auto");
class ml {
  constructor() {
    c(this, "elements", /* @__PURE__ */ new Map());
  }
  addElement(e, t, r) {
    this.elements.set(e, { name: t, typeDescription: r });
  }
  getByName(e) {
    return Array.from(this.elements.entries()).find(([t, r]) => r.name === e)?.[0];
  }
  getByTypeDescription(e) {
    return Array.from(this.elements.entries()).find(([t, r]) => r.typeDescription === e)?.[0];
  }
  getNameByClass(e) {
    return this.elements.get(e)?.name;
  }
  getNewValue(e) {
    const t = this.getByTypeDescription(e);
    if (!t)
      throw new Error(`Class type ${e} not found`);
    return new t();
  }
}
const he = new ml();
var gl = Object.defineProperty, yl = Object.getOwnPropertyDescriptor, ki = (n, e, t, r) => {
  for (var i = r > 1 ? void 0 : r ? yl(e, t) : e, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = (r ? o(e, t, i) : o(i)) || i);
  return r && i && gl(e, t, i), i;
};
class bn {
  constructor(e, t, r) {
    c(this, "elementType");
    c(this, "parentListIndex");
    c(this, "parentList");
    this.elementType = e, this.parentListIndex = t, this.parentList = r;
  }
  get elementTypeDescription() {
    return he.getNameByClass(this.elementType) ?? "";
  }
}
ki([
  O({ name: "elementType", toClassOnly: !0 }),
  mt(
    (n) => he.getByName(n.value),
    { toClassOnly: !0 }
  )
], bn.prototype, "elementType", 2);
ki([
  O({ name: "elementType", toPlainOnly: !0 })
], bn.prototype, "elementTypeDescription", 1);
ki([
  O()
], bn.prototype, "parentListIndex", 2);
ki([
  O()
], bn.prototype, "parentList", 2);
class Qo extends bn {
  constructor(e, t, r, i, s) {
    super(e, t, r), this.element = i, this.parent = s;
  }
}
class ai {
  /**
   * @param index - The index of the element in its parent list
   * @param parentList - The type of the parent list containing this element
   * @param parent - The parent element that contains this element
   */
  constructor(e, t, r) {
    this.parentListIndex = e, this.parentList = t, this.parent = r;
  }
}
class Ir {
  static getCstPath(e) {
    const t = [];
    let r = e;
    for (; r && r.parent; ) {
      if (!r.parentList) return [];
      const i = r.parent, s = i.getList(r.parentList);
      if (!s)
        throw new Error(`List ${r.parentList} not found in ${i.type}`);
      const o = s.indexOf(r);
      if (o === -1) return [];
      t.push(new bn(r.constructor, o, r.parentList)), r = r.parent;
    }
    return t.reverse();
  }
  static getElementPosition(e, t, r) {
    const i = this.findElementByCstPath(e, r);
    if (!i || i.constructor !== t.constructor) return;
    const s = r[r.length - 1];
    return new ai(s.parentListIndex, s.parentList, i.parent ?? e);
  }
  static getContainerForNewElement(e, t) {
    const r = this.getCstPathWithElements(e, t, !0);
    if (r.length === 0) return new ai(0, q.Items, e);
    let i = r.length - 1;
    for (; i >= 0 && !r[i].parent?.isContainer; )
      i--;
    return i === -1 ? new ai(0, q.Items, e) : new ai(
      r[i].parentListIndex,
      r[i].parentList,
      r[i].parent ?? e
    );
  }
  static getCstPathWithElements(e, t, r = !1) {
    if (t.length === 0)
      return [new Qo(e.constructor, 0, q.Items, e)];
    const i = [];
    let s = e;
    for (let o = 0; o < t.length; o++) {
      const a = t[o];
      if (!s) return [];
      const u = s.getList(a.parentList);
      if (!u) return [];
      const l = r && o == t.length - 1;
      let h;
      if (!l) {
        if (h = u[a.parentListIndex], !h) return [];
        if (h.constructor !== a.elementType) return [];
      }
      i.push(
        new Qo(a.elementType, a.parentListIndex, a.parentList, h, s)
      ), s = h;
    }
    return i;
  }
  static findElementByCstPath(e, t) {
    const r = this.getCstPathWithElements(e, t);
    if (r.length !== 0)
      return r[r.length - 1].element;
  }
}
class fu {
  static transform(e) {
    const t = e.obj.НаборСвойств;
    return t ? new Map(Object.entries(t)) : /* @__PURE__ */ new Map();
  }
}
var Tl = Object.defineProperty, El = Object.getOwnPropertyDescriptor, nn = (n, e, t, r) => {
  for (var i = r > 1 ? void 0 : r ? El(e, t) : e, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = (r ? o(e, t, i) : o(i)) || i);
  return r && i && Tl(e, t, i), i;
};
class Q {
  constructor() {
    c(this, "type", "");
    c(this, "elementType", "");
    c(this, "elementKind", "");
    c(this, "properties", /* @__PURE__ */ new Map());
    c(this, "elementId", "");
    c(this, "unknownProperties", []);
    c(this, "propertyTypes", {});
    c(this, "parent");
    c(this, "parentList");
  }
  getList(e) {
    return this.getChildrenFields().includes(e) ? this[e] : void 0;
  }
  add(e, t) {
    const r = this.getList(e);
    if (!r)
      throw new Error(`List ${e} not found in ${this.type}`);
    r.push(...t);
    for (let i of t)
      i.parent = this, i.parentList = e;
  }
  getCstPath() {
    return Ir.getCstPath(this);
  }
  getElementByElementId(e) {
    if (this.elementId === e) return this;
    for (let t of this.getChildrenFields()) {
      const r = this.getList(t);
      if (r)
        for (let i of r) {
          const s = i.getElementByElementId(e);
          if (s) return s;
        }
    }
  }
  getAttributes() {
    const e = [];
    for (let t of this.getChildrenFields()) {
      const r = this.getList(t);
      if (r)
        for (let i of r) {
          let s = i.getAttributes();
          e.push(...s);
        }
    }
    return e;
  }
  getAllElements() {
    const e = [this];
    for (let t of this.getChildrenFields()) {
      const r = this.getList(t);
      if (r)
        for (let i of r)
          e.push(...i.getAllElements());
    }
    return e;
  }
  findElementByCstPath(e) {
    return Ir.findElementByCstPath(this, e);
  }
  getContainerForNewElement(e) {
    return Ir.getContainerForNewElement(this, e);
  }
  getElementPosition(e, t) {
    return Ir.getElementPosition(this, e, t);
  }
  updateParents() {
    for (let e of this.getChildrenFields()) {
      const t = this.getList(e);
      if (t)
        for (let r of t)
          r.parent = this, r.parentList = e, r.updateParents();
    }
  }
  getProperty(e) {
    const t = this.getNormalizedKey(e);
    return t ? this.properties.get(t) : void 0;
  }
  setProperty(e, t) {
    const r = this.properties, i = this.getNormalizedKey(e);
    i && r.delete(i), t !== void 0 && r.set(e, t);
  }
  getNormalizedKey(e) {
    return Array.from(this.properties.keys()).find((t) => t.toLowerCase() === e.toLowerCase());
  }
  get alignment() {
    const e = this.getProperty(this.constructor.aligmentProperty);
    return e || lt.Left;
  }
  set alignment(e) {
    this.setProperty(this.constructor.aligmentProperty, e);
  }
  getChildrenFields() {
    return this.constructor.childrenFields;
  }
}
c(Q, "aligmentProperty", "ГоризонтальноеПоложениеВГруппе"), c(Q, "childrenFields", []);
nn([
  O({ name: "Тип" })
], Q.prototype, "type", 2);
nn([
  O({ name: "ТипЭлемента", groups: ["production"] })
], Q.prototype, "elementType", 2);
nn([
  O({ name: "ВидЭлемента", groups: ["production"] })
], Q.prototype, "elementKind", 2);
nn([
  O({ name: "НаборСвойств" }),
  mt(fu.transform, { toClassOnly: !0 })
], Q.prototype, "properties", 2);
nn([
  O({ name: "УИД", groups: ["production"] })
], Q.prototype, "elementId", 2);
nn([
  O({ name: "НеизвестныеСвойства", groups: ["production"], toPlainOnly: !0 })
], Q.prototype, "unknownProperties", 2);
nn([
  O({ name: "ТипыСвойств", groups: ["production"], toPlainOnly: !0 })
], Q.prototype, "propertyTypes", 2);
nn([
  O({ name: "Путь", groups: ["production"] })
], Q.prototype, "getCstPath", 1);
class Hr {
  static toPascalCase(e, t) {
    if (!e || typeof e != "string") return;
    const r = e.replace(/№/g, "Номер"), i = Hr.clean(r, !1);
    if (!i)
      return;
    const s = i.split(/[ \t]+/).filter(Boolean);
    if (s.length === 0) return;
    let o = s.map((a) => a[0].toUpperCase() + a.slice(1).toLowerCase()).join("");
    if (!t && /^\d/.test(o) && (o = o.replace(/^\d+/, "")), !!o)
      return t && (o = t + o), o;
  }
  static clean(e, t = !0) {
    if (!e || typeof e != "string") return;
    const r = t ? /[^a-zA-Zа-яА-ЯёЁіїєґІЇЄҐ0-9_]/g : /[^a-zA-Zа-яА-ЯёЁіїєґІЇЄҐ0-9_ \t]/g;
    return e.replace(r, "");
  }
}
class hn {
  static format(e, t) {
    for (const r of t) {
      const i = e.getProperty(r.property);
      if (!i) continue;
      const s = Hr.toPascalCase(i, r.prefix);
      if (s)
        return s;
    }
  }
}
class Zo {
  constructor() {
    // Хранит счетчики для каждого scope: { scope1 → { name1 → count, name2 → count }, scope2 → {...} }
    c(this, "scopes", /* @__PURE__ */ new Map());
  }
  /**
   * Получить имя с номером в указанном scope.
   * @param name - Входное имя (может содержать цифры в конце).
   * @param scope - Область видимости нумерации
   * @return Имя с добавленным номером (если требуется).
   */
  getNumberedName(e, t = void 0) {
    const { text: r, digits: i } = this.extractTextNumberParts(e), s = r.toLowerCase();
    this.scopes.has(t) || this.scopes.set(t, /* @__PURE__ */ new Map());
    const o = this.scopes.get(t);
    let a = [];
    o.has(s) ? a = o.get(s) : o.set(s, a);
    const u = this.popNextFreeNumber(a, i);
    return e + u;
  }
  popNextFreeNumber(e, t) {
    let r = t, i = 0, s = parseInt(t), o = 0;
    for (const a of e) {
      if (a.toString() == r && (i++, r = (t == "0" ? "" : t) + i.toString(), s = parseInt(r)), a > s)
        break;
      o++;
    }
    return e.splice(o, 0, s), i === 0 ? "" : i.toString();
  }
  reset() {
    this.scopes.clear();
  }
  extractTextNumberParts(e) {
    const t = RegExp(/(\d+)$/).exec(e);
    if (t) {
      const r = t[0];
      return { text: e.slice(0, t.index), digits: r };
    }
    return { text: e, digits: "0" };
  }
}
var we = /* @__PURE__ */ ((n) => (n.Attribute = "attributeId", n.TableCheckboxAttibute = "checkboxAttributeId", n.Element = "elementId", n.TableCheckboxElement = "checkboxElementId", n.TableCheckboxGroupElement = "checkboxGroupElementId", n.TableVerticalGroupElement = "verticalGroupElementId", n.TableHorizontalGroupElement = "horizontalGroupElementId", n))(we || {});
class Cl {
  constructor() {
    c(this, "elements", []);
    c(this, "queue", []);
    c(this, "elementNameDistributor", new Zo());
    c(this, "attributeNameDistributor", new Zo());
  }
  add(e) {
    this.elements.push(e);
  }
  generate() {
    this.fillQueue(), this.sort(), this.generateNames();
  }
  reset() {
    this.elements.length = 0, this.queue.length = 0, this.elementNameDistributor.reset(), this.attributeNameDistributor.reset();
  }
  generateNames() {
    for (const e of this.queue) {
      const t = e.element.getIdTemplate({
        parent: e.parent,
        type: e.type,
        generator: this
      }), r = this.isAttribute(e.type) ? this.attributeNameDistributor.getNumberedName(t, e.parent) : this.elementNameDistributor.getNumberedName(t);
      e.element[e.type] = r;
    }
  }
  isAttribute(e) {
    return e === "attributeId" || e === "checkboxAttributeId";
  }
  fillQueue() {
    let e = 0;
    for (const t of this.elements) {
      const r = t.getIdGeneratorQueue();
      for (const i of r) {
        const s = {
          ...i,
          element: t,
          order: e++
        };
        this.queue.push(s);
      }
    }
  }
  sort() {
    this.queue.sort((e, t) => e.type !== t.type ? this.getTypeOrder(e.type) - this.getTypeOrder(t.type) : e.highPriority !== t.highPriority ? e.highPriority ? -1 : 1 : !e.parent && t.parent ? -1 : e.parent && !t.parent ? 1 : (!e.parent && !t.parent, e.order - t.order));
  }
  getTypeOrder(e) {
    return {
      attributeId: 0,
      checkboxAttributeId: 1,
      elementId: 2,
      checkboxElementId: 3,
      checkboxGroupElementId: 4,
      verticalGroupElementId: 5,
      horizontalGroupElementId: 6
    }[e];
  }
}
var Al = Object.defineProperty, bl = (n, e, t, r) => {
  for (var i = void 0, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = o(e, t, i) || i);
  return i && Al(e, t, i), i;
};
class jr extends Q {
  constructor() {
    super(...arguments);
    c(this, "attributeId", "");
  }
  getIdTemplate(t) {
    return t.type === we.Attribute ? this.getAttributeIdTemplate(t) : this.getElementIdTemplate(t);
  }
  getIdGeneratorQueue() {
    const t = this.getProperty("Путь") !== void 0 || this.getProperty("Имя") !== void 0;
    return [
      { type: we.Attribute, highPriority: t },
      { type: we.Element, highPriority: t }
    ];
  }
  getAttributeIdTemplate(t) {
    const r = [{ property: "Путь" }, { property: "Имя" }, { property: "Заголовок" }];
    return hn.format(this, r) ?? this.defaultId;
  }
  getElementIdTemplate(t) {
    const r = [{ property: "Имя" }];
    let i = hn.format(this, r);
    return i || this.attributeId;
  }
}
bl([
  O({ name: "УИДАтрибута", groups: ["production"] })
], jr.prototype, "attributeId");
class gt extends Q {
  getIdTemplate(e) {
    return this.getElementIdTemplate(e);
  }
  getIdGeneratorQueue() {
    const e = this.getProperty("Имя") !== void 0;
    return [{ type: we.Element, highPriority: e }];
  }
  getElementIdTemplate(e) {
    const t = [{ property: "Имя" }, { property: "Заголовок" }];
    let r = hn.format(this, t);
    return r || this.defaultId;
  }
}
const Nr = class Nr {
  static get discriminatorOptions() {
    return Nr._discriminatorOptions;
  }
  static addClass(e, t) {
    Nr._discriminatorOptions.discriminator.subTypes.push({
      value: e,
      name: t
    });
  }
};
c(Nr, "_discriminatorOptions", {
  discriminator: {
    property: "Тип",
    subTypes: []
  },
  keepDiscriminatorProperty: !0
});
let H = Nr;
class Xn {
  formatSingleLine(e, t) {
    const r = this.formatProperties(e, t);
    return r ? [r] : [];
  }
  format(e, t) {
    const r = this.formatProperties(e, t);
    return r ? [" " + r] : [];
  }
  formatTypeDescription(e) {
    const t = new Array();
    if (e.auto)
      return "";
    const r = this.getFormatNumber(e, "Число", !0);
    r && t.push(r);
    const i = this.getFormatString(e, "Строка", !0);
    i && t.push(i);
    const s = this.getFormatData(e, "Дата", !0);
    s && t.push(s);
    for (const o of e.types)
      o === "Число" || o === "Дата" || o === "Строка" || t.push(o);
    return t.length === 0 ? "" : [...t].sort((o, a) => o.localeCompare(a)).join(", ");
  }
  formatProperties(e, t) {
    const r = t?.excludeProperties.map((u) => u.toLowerCase()) ?? [], i = "%1 = %2", s = [], o = e.typeDescription;
    if (o) {
      const u = this.formatTypeDescription(o);
      u && s.push(i.replace("%1", "Тип").replace("%2", u));
    }
    for (const [u, l] of e.properties.entries()) {
      if (r.includes(u.toLowerCase()))
        continue;
      let h = "";
      Array.isArray(l) ? h = l.join(", ") : typeof l == "string" ? h = l.trim() : typeof l == "boolean" ? h = l ? "Да" : "Нет" : h = String(l), s.push(i.replace("%1", u).replace("%2", h));
    }
    return s.length === 0 ? void 0 : "{" + [...s].sort((u, l) => u.localeCompare(l)).join("; ") + "}";
  }
  getFormatNumber(e, t, r) {
    if (e.types.indexOf(t) === -1)
      return;
    const i = new Array();
    if (e.digits !== 0 && i.push(e.digits), e.fractionDigits !== 0 && i.push(e.fractionDigits), !(!r && i.length === 0))
      return this.getOperationRepresentation(t, i);
  }
  getFormatString(e, t, r) {
    if (e.types.indexOf(t) === -1)
      return;
    const i = new Array();
    return e.length !== 0 && i.push(e.length), !r && i.length === 0 ? "" : this.getOperationRepresentation(t, i);
  }
  getFormatData(e, t, r) {
    if (e.types.indexOf(t) === -1)
      return;
    const i = new Array();
    if (e.dateFractions !== De.Date) {
      const s = r ? "" : "ЧастиДаты.";
      i.push(s + e.dateFractions);
    }
    if (!(!r && i.length === 0))
      return this.getOperationRepresentation(t, i);
  }
  getOperationRepresentation(e, t) {
    let r = e;
    return t.length === 0 ? r : r + "(" + t.join(", ") + ")";
  }
}
var wl = Object.defineProperty, Qn = (n, e, t, r) => {
  for (var i = void 0, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = o(e, t, i) || i);
  return i && wl(e, t, i), i;
};
const Xt = class {
  constructor(e, t) {
    c(this, "name");
    c(this, "typeDescription");
    c(this, "isTable", !1);
    c(this, "isNew", !1);
    c(this, "singleTypeDescription", "");
    c(this, "items");
    this.name = e, this.typeDescription = t, this.isTable = t.isTable(), this.isNew = t.isNew;
    const r = new Xn();
    this.singleTypeDescription = r.formatTypeDescription(t);
  }
};
Qn([
  O({ name: "Имя" })
], Xt.prototype, "name");
Qn([
  O({ name: "ОписаниеТипов" })
], Xt.prototype, "typeDescription");
Qn([
  O({ name: "ЭтоТаблица" })
], Xt.prototype, "isTable");
Qn([
  O({ name: "ЭтоНовый" })
], Xt.prototype, "isNew");
Qn([
  O({ name: "ОдиночныйТип" })
], Xt.prototype, "singleTypeDescription");
Qn([
  O({ name: "Значения" }),
  ie(() => Xt)
], Xt.prototype, "items");
let Ei = Xt;
var Il = Object.defineProperty, vl = Object.getOwnPropertyDescriptor, $e = (n, e, t, r) => {
  for (var i = r > 1 ? void 0 : r ? vl(e, t) : e, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = (r ? o(e, t, i) : o(i)) || i);
  return r && i && Il(e, t, i), i;
}, zt;
const Me = (zt = class extends Q {
  constructor() {
    super(...arguments);
    c(this, "type", "КолонкаТаблицы");
    c(this, "elementType", "ПолеФормы");
    c(this, "elementKind", "ПолеВвода");
    c(this, "_hasValue", !1);
    c(this, "attributeId", "");
    c(this, "typeDescription", new ge());
    c(this, "hasCheckbox", !1);
    c(this, "checkboxElementId", "");
    c(this, "checkboxAttributeId", "");
    c(this, "checkboxGroupElementId", "");
    c(this, "verticalGroupElementId", "");
    c(this, "horizontalGroupElementId", "");
    c(this, "typeDescriptionCheckbox", new ge("Булево"));
    c(this, "items", []);
    c(this, "table");
  }
  get hasValue() {
    return this._hasValue || !this.hasCheckbox;
  }
  set hasValue(t) {
    this._hasValue = t;
  }
  get needCheckboxGroup() {
    return this.hasCheckbox && this._hasValue;
  }
  get needVerticalGroup() {
    return this.items.length > 0;
  }
  get needHorizontalGroup() {
    return this.items.length > 1;
  }
  get isContainer() {
    return !1;
  }
  getAllColumns() {
    const t = [];
    for (const r of this.items)
      r instanceof zt && t.push(r), t.push(...r.getAllColumns());
    return t;
  }
  getIdGeneratorQueue() {
    if (!this.table)
      throw new Error("Table is not set");
    const t = this.getProperty("Путь") !== void 0 || this.getProperty("Имя") !== void 0;
    let r = [];
    return this.hasValue && (r.push({ type: we.Attribute, highPriority: t, parent: this.table }), r.push({ type: we.Element, highPriority: t })), this.hasCheckbox && (r.push({ type: we.TableCheckboxAttibute, highPriority: t, parent: this.table }), r.push({ type: we.TableCheckboxElement, highPriority: t })), this.needCheckboxGroup && r.push({ type: we.TableCheckboxGroupElement, highPriority: t }), this.needVerticalGroup && r.push({ type: we.TableVerticalGroupElement, highPriority: t }), this.needHorizontalGroup && r.push({ type: we.TableHorizontalGroupElement, highPriority: t }), r;
  }
  getIdTemplate(t) {
    if (t.type === we.Attribute)
      return this.getAttributeIdTemplate();
    if (t.type === we.Element)
      return this.getElementIdTemplate();
    if (t.type === we.TableCheckboxAttibute)
      return this.getTableCheckboxAttributeIdTemplate();
    if (t.type === we.TableCheckboxElement)
      return this.getTableCheckboxElementIdTemplate();
    if (t.type === we.TableCheckboxGroupElement)
      return this.getTableCheckboxGroupElementIdTemplate();
    if (t.type === we.TableVerticalGroupElement)
      return this.getTableVerticalGroupElementIdTemplate();
    if (t.type === we.TableHorizontalGroupElement)
      return this.getTableHorizontalGroupElementIdTemplate();
    throw new Error("Unknown request type");
  }
  getAttributeIdTemplate() {
    const t = [{ property: "Путь" }, { property: "Имя" }, { property: "Заголовок" }];
    return hn.format(this, t) ?? "Колонка";
  }
  getElementIdTemplate() {
    if (!this.table)
      throw new Error("Table is not set");
    const t = this.table.elementId;
    return this.getBaseElementIdTemplate(t);
  }
  getTableCheckboxAttributeIdTemplate() {
    if (!this.table)
      throw new Error("Table is not set");
    const t = this.table.elementId, r = "Флажок", i = [{ property: "ПутьФлажок" }];
    return this.hasValue ? (i.push({ property: "ИмяФлажок" }), i.push({ property: "Путь", prefix: r }), i.push({ property: "Заголовок", prefix: r })) : (i.push({ property: "Путь" }), i.push({ property: "ИмяФлажок" }), i.push({ property: "Заголовок" })), t + (hn.format(this, i) ?? r);
  }
  getTableCheckboxElementIdTemplate() {
    if (!this.table)
      throw new Error("Table is not set");
    const t = this.table.elementId, r = [{ property: "ИмяФлажок" }];
    let i = hn.format(this, r);
    return i || t + this.checkboxAttributeId;
  }
  getTableCheckboxGroupElementIdTemplate() {
    return this.getBaseElementIdTemplate("ГруппаВместе");
  }
  getTableVerticalGroupElementIdTemplate() {
    return this.getBaseElementIdTemplate("ГруппаВертикальная");
  }
  getTableHorizontalGroupElementIdTemplate() {
    return this.getBaseElementIdTemplate("ГруппаГоризонтальная");
  }
  getBaseElementIdTemplate(t) {
    const r = [{ property: "Имя" }];
    let i = hn.format(this, r);
    return i || t + this.attributeId;
  }
  getAttributes() {
    const t = super.getAttributes();
    return this.attributeId && t.push(new Ei(this.attributeId, this.typeDescription)), this.checkboxAttributeId && t.push(new Ei(this.checkboxAttributeId, this.typeDescriptionCheckbox)), t;
  }
}, c(zt, "aligmentProperty", "ГоризонтальноеПоложение"), c(zt, "childrenFields", [q.Items]), zt);
$e([
  O({ name: "УИДАтрибута", groups: ["production"] })
], Me.prototype, "attributeId", 2);
$e([
  O({ name: "ОписаниеТипов" }),
  ie(() => ge)
], Me.prototype, "typeDescription", 2);
$e([
  O({ name: "ЕстьЗначение" })
], Me.prototype, "hasValue", 1);
$e([
  O({ name: "ЕстьГруппаВместе" })
], Me.prototype, "needCheckboxGroup", 1);
$e([
  O({ name: "ЕстьВертикальнаяГруппа" })
], Me.prototype, "needVerticalGroup", 1);
$e([
  O({ name: "ЕстьГоризонтальнаяГруппа" })
], Me.prototype, "needHorizontalGroup", 1);
$e([
  O({ name: "ЕстьФлажок" })
], Me.prototype, "hasCheckbox", 2);
$e([
  O({ name: "УИДФлажок", groups: ["production"] })
], Me.prototype, "checkboxElementId", 2);
$e([
  O({ name: "УИДАтрибутаФлажок", groups: ["production"] })
], Me.prototype, "checkboxAttributeId", 2);
$e([
  O({ name: "УИДГруппаВместе", groups: ["production"] })
], Me.prototype, "checkboxGroupElementId", 2);
$e([
  O({ name: "УИДВертикальнаяГруппа", groups: ["production"] })
], Me.prototype, "verticalGroupElementId", 2);
$e([
  O({ name: "УИДГоризонтальнаяГруппа", groups: ["production"] })
], Me.prototype, "horizontalGroupElementId", 2);
$e([
  O({ name: "ОписаниеТиповФлажок" })
], Me.prototype, "typeDescriptionCheckbox", 2);
$e([
  O({ name: "Колонки" }),
  ie(() => Q, H.discriminatorOptions)
], Me.prototype, "items", 2);
$e([
  dl()
], Me.prototype, "table", 2);
let kt = Me;
H.addClass(kt, "КолонкаТаблицы");
he.addElement(kt, "TableColumnElement", "КолонкаТаблицы");
var Ol = Object.defineProperty, Wr = (n, e, t, r) => {
  for (var i = void 0, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = o(e, t, i) || i);
  return i && Ol(e, t, i), i;
};
class Qe extends Q {
  constructor() {
    super(...arguments);
    c(this, "type", "ЯчейкаТаблицы");
    c(this, "properties", /* @__PURE__ */ new Map());
    c(this, "unknownProperties", []);
    c(this, "value", "");
    c(this, "hasCheckbox", !1);
    c(this, "valueCheckbox", !1);
  }
  isEmpty() {
    return this.value.trim() == "";
  }
  getIdTemplate(t) {
    return "";
  }
  getIdGeneratorQueue() {
    return [];
  }
  get isContainer() {
    return !1;
  }
}
Wr([
  O({ name: "НаборСвойств" }),
  mt(fu.transform, { toClassOnly: !0 })
], Qe.prototype, "properties");
Wr([
  O({ name: "НеизвестныеСвойства", groups: ["production"] })
], Qe.prototype, "unknownProperties");
Wr([
  O({ name: "Значение" })
], Qe.prototype, "value");
Wr([
  O({ name: "ЕстьФлажок" })
], Qe.prototype, "hasCheckbox");
Wr([
  O({ name: "ЗначениеФлажка" })
], Qe.prototype, "valueCheckbox");
H.addClass(Qe, "ЯчейкаТаблицы");
he.addElement(Qe, "TableCellElement", "ЯчейкаТаблицы");
var _l = Object.defineProperty, Gs = (n, e, t, r) => {
  for (var i = void 0, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = o(e, t, i) || i);
  return i && _l(e, t, i), i;
}, As;
const mn = (As = class extends Q {
  constructor() {
    super(...arguments);
    c(this, "type", "СтрокаТаблицы");
    c(this, "itemsImportCache", /* @__PURE__ */ new Map());
    c(this, "items", /* @__PURE__ */ new Map());
    c(this, "itemsDescription", /* @__PURE__ */ new Map());
    c(this, "rows", []);
  }
  getByColumn(t) {
    return this.items.get(t);
  }
  getByCheckboxColumn(t) {
    return this.items.get(t);
  }
  getIdTemplate(t) {
    return "";
  }
  getIdGeneratorQueue() {
    return [];
  }
  extractFromCache(t) {
    this.items = /* @__PURE__ */ new Map();
    for (const r of t) {
      let i = r.attributeId == "" ? this.itemsImportCache.get(r.checkboxAttributeId) : this.itemsImportCache.get(r.attributeId);
      i && this.items.set(r, i);
    }
    this.itemsImportCache.clear();
  }
  static transformCellsToPlain(t) {
    const r = /* @__PURE__ */ new Map();
    for (const [i, s] of t.value.entries()) {
      const o = i.attributeId === "" ? i.checkboxAttributeId : i.attributeId;
      r.set(o, s);
    }
    return r;
  }
  static transformCellsToClass(t) {
    const r = t.obj.Ячейки, i = /* @__PURE__ */ new Map();
    for (const [s, o] of Object.entries(r))
      i.set(s, fl(Qe, o, { strategy: "excludeAll" }));
    return i;
  }
  get isContainer() {
    return !1;
  }
}, c(As, "childrenFields", [q.Rows]), As);
Gs([
  O({ name: "Ячейки", toClassOnly: !0 }),
  ie(() => Qe, {}),
  mt(mn.transformCellsToClass, { toClassOnly: !0 })
], mn.prototype, "itemsImportCache");
Gs([
  O({ name: "Ячейки", toPlainOnly: !0 }),
  ie(() => Qe),
  mt(mn.transformCellsToPlain, { toPlainOnly: !0 })
], mn.prototype, "items");
Gs([
  O({ name: "Строки" }),
  ie(() => mn)
], mn.prototype, "rows");
let Lr = mn;
H.addClass(Lr, "СтрокаТаблицы");
he.addElement(Lr, "TableRowElement", "СтрокаТаблицы");
var xl = Object.defineProperty, Hs = (n, e, t, r) => {
  for (var i = void 0, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = o(e, t, i) || i);
  return i && xl(e, t, i), i;
};
class Ue extends jr {
  constructor() {
    super(...arguments);
    c(this, "type", "Таблица");
    c(this, "elementType", "ТаблицаФормы");
    c(this, "elementKind", "БезВида");
    c(this, "columns", []);
    c(this, "rows", []);
    c(this, "typeDescription", new ge("ТаблицаЗначений"));
  }
  get defaultId() {
    return this.type;
  }
  getAllColumns() {
    const t = [];
    for (const r of this.columns)
      r instanceof kt && t.push(r), t.push(...r.getAllColumns());
    return t;
  }
  getColumnByAttributeId(t) {
    return this.getAllColumns().find((i) => i.attributeId === t);
  }
  afterImport() {
    const t = this.getAllColumns();
    for (const r of t)
      r.table = this;
    this.extractRowsFromCacheHierarchy(t, this.rows);
  }
  get isContainer() {
    return !1;
  }
  updateParents() {
    super.updateParents();
    const t = this.getAllColumns();
    for (const r of t)
      r.table = this;
  }
  extractRowsFromCacheHierarchy(t, r) {
    for (const i of r)
      i.extractFromCache(t), this.extractRowsFromCacheHierarchy(t, i.rows);
  }
  getAttributes() {
    const t = [], r = new Ei(this.attributeId, this.typeDescription), i = this.getAllColumns();
    r.items = [];
    for (const s of i) {
      const o = s.getAttributes();
      r.items.push(...o);
    }
    return t.push(r), t;
  }
}
c(Ue, "childrenFields", [q.Columns, q.Rows]);
Hs([
  O({ name: "Колонки" }),
  ie(() => Q, H.discriminatorOptions)
], Ue.prototype, "columns");
Hs([
  O({ name: "Строки" }),
  ie(() => Lr)
], Ue.prototype, "rows");
Hs([
  O({ name: "ОписаниеТипов" }),
  ie(() => ge)
], Ue.prototype, "typeDescription");
H.addClass(Ue, "Таблица");
H.addClass(Ue, "Дерево");
he.addElement(Ue, "TableElement", "Таблица");
const Pr = class Pr {
  static isTable(e) {
    return e instanceof Ue;
  }
  static transformTable(e) {
    e.afterImport();
  }
};
c(Pr, "transform", (e) => {
  const t = Array.isArray(e.value) ? e.value : [e.value];
  for (const r of t)
    Pr.isTable(r) && Pr.transformTable(r);
  return e.value;
});
let Qt = Pr;
var Rl = Object.defineProperty, Nl = (n, e, t, r) => {
  for (var i = void 0, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = o(e, t, i) || i);
  return i && Rl(e, t, i), i;
};
class Mt extends gt {
  constructor() {
    super(...arguments);
    c(this, "type", "Форма");
    c(this, "elementType", "Форма");
    c(this, "elementKind", "БезВида");
    c(this, "items", []);
  }
  get defaultId() {
    return "Форма";
  }
  get isContainer() {
    return !0;
  }
}
c(Mt, "childrenFields", [q.Items]);
Nl([
  O({ name: "Элементы" }),
  ie(() => Q, H.discriminatorOptions),
  mt(Qt.transform, { toClassOnly: !0 })
], Mt.prototype, "items");
H.addClass(Mt, "Форма");
he.addElement(Mt, "FormElement", "Форма");
var Pl = Object.defineProperty, pu = (n, e, t, r) => {
  for (var i = void 0, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = o(e, t, i) || i);
  return i && Pl(e, t, i), i;
};
class gn extends jr {
  constructor() {
    super(...arguments);
    c(this, "type", "ПолеВвода");
    c(this, "elementType", "ПолеФормы");
    c(this, "elementKind", "ПолеВвода");
    c(this, "value", "");
    c(this, "typeDescription", new ge());
  }
  getAttributes() {
    const t = super.getAttributes();
    return t.push(new Ei(this.attributeId, this.typeDescription)), t;
  }
  get defaultId() {
    return "ПолеВвода";
  }
  get isContainer() {
    return !1;
  }
}
pu([
  O({ name: "Значение" })
], gn.prototype, "value");
pu([
  O({ name: "ОписаниеТипов" }),
  ie(() => ge)
], gn.prototype, "typeDescription");
H.addClass(gn, "ПолеВвода");
he.addElement(gn, "InputElement", "ПолеВвода");
class Fi extends gt {
  constructor() {
    super(...arguments);
    c(this, "type", "Надпись");
    c(this, "elementType", "ДекорацияФормы");
    c(this, "elementKind", "Надпись");
  }
  get defaultId() {
    return "Надпись";
  }
  get isContainer() {
    return !1;
  }
}
H.addClass(Fi, "Надпись");
he.addElement(Fi, "LabelElement", "Надпись");
var Ll = Object.defineProperty, mu = (n, e, t, r) => {
  for (var i = void 0, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = o(e, t, i) || i);
  return i && Ll(e, t, i), i;
};
class Zn extends jr {
  constructor() {
    super(...arguments);
    c(this, "type", "ПолеФлажка");
    c(this, "elementType", "ПолеФормы");
    c(this, "elementKind", "ПолеФлажка");
    c(this, "value", !1);
    c(this, "typeDescription", new ge("Булево"));
  }
  get defaultId() {
    return "Флажок";
  }
  get isContainer() {
    return !1;
  }
}
mu([
  O({ name: "Значение" })
], Zn.prototype, "value");
mu([
  O({ name: "ОписаниеТипов" }),
  ie(() => ge)
], Zn.prototype, "typeDescription");
H.addClass(Zn, "ПолеФлажка");
he.addElement(Zn, "CheckboxElement", "ПолеФлажка");
var Sl = Object.defineProperty, gu = (n, e, t, r) => {
  for (var i = void 0, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = o(e, t, i) || i);
  return i && Sl(e, t, i), i;
};
class Jn extends jr {
  constructor() {
    super(...arguments);
    c(this, "type", "ПолеПереключателя");
    c(this, "elementType", "ПолеФормы");
    c(this, "elementKind", "ПолеПереключателя");
    c(this, "value", 0);
    c(this, "typeDescription", new ge("Число", { digits: 10 }));
  }
  get defaultId() {
    return "Переключатель";
  }
  get isContainer() {
    return !1;
  }
}
gu([
  O({ name: "Значение" })
], Jn.prototype, "value");
gu([
  O({ name: "ОписаниеТипов" }),
  ie(() => ge)
], Jn.prototype, "typeDescription");
H.addClass(Jn, "ПолеПереключателя");
he.addElement(Jn, "RadioButtonElement", "ПолеПереключателя");
var Ml = Object.defineProperty, kl = (n, e, t, r) => {
  for (var i = void 0, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = o(e, t, i) || i);
  return i && Ml(e, t, i), i;
}, fn;
const yu = (fn = class extends gt {
  constructor() {
    super(...arguments);
    c(this, "type", "КнопкаФормы");
    c(this, "elementType", "КнопкаФормы");
    c(this, "elementKind", "БезВида");
    c(this, "items", []);
  }
  get defaultId() {
    return this.type === "Подменю" ? "Подменю" : "Кнопка";
  }
  switchToSubmenu() {
    this.type = "Подменю", this.elementType = "ГруппаФормы", this.elementKind = "Подменю";
  }
  getAllButtons() {
    const t = [];
    for (const r of this.items) {
      if (r instanceof fn) {
        t.push(r);
        continue;
      }
      t.push(...r.getAllButtons());
    }
    return t;
  }
  get isContainer() {
    return !1;
  }
}, c(fn, "childrenFields", [q.Items]), fn);
kl([
  O({ name: "Элементы" }),
  ie(() => Q, H.discriminatorOptions)
], yu.prototype, "items");
let wn = yu;
H.addClass(wn, "КнопкаФормы");
H.addClass(wn, "Подменю");
he.addElement(wn, "ButtonElement", "КнопкаФормы");
var Fl = Object.defineProperty, Dl = (n, e, t, r) => {
  for (var i = void 0, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = o(e, t, i) || i);
  return i && Fl(e, t, i), i;
};
class yn extends gt {
  constructor() {
    super(...arguments);
    c(this, "type", "ГруппаКнопок");
    c(this, "elementType", "ГруппаФормы");
    c(this, "elementKind", "ГруппаКнопок");
    c(this, "items", []);
  }
  getAllButtons() {
    return [this, ...this.items];
  }
  get defaultId() {
    return "Группа";
  }
  get isContainer() {
    return !1;
  }
}
c(yn, "childrenFields", [q.Items]);
Dl([
  O({ name: "Элементы" }),
  ie(() => Q, H.discriminatorOptions)
], yn.prototype, "items");
H.addClass(yn, "ГруппаКнопок");
he.addElement(yn, "ButtonGroupElement", "ГруппаКнопок");
var Ul = Object.defineProperty, Bl = (n, e, t, r) => {
  for (var i = void 0, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = o(e, t, i) || i);
  return i && Ul(e, t, i), i;
};
class er extends gt {
  constructor() {
    super(...arguments);
    c(this, "type", "КоманднаяПанель");
    c(this, "elementType", "ГруппаФормы");
    c(this, "elementKind", "КоманднаяПанель");
    c(this, "items", []);
  }
  get defaultId() {
    return "КоманднаяПанель";
  }
  getAllButtons() {
    const t = [];
    for (const r of this.items) {
      if (r instanceof wn) {
        t.push(r);
        continue;
      }
      t.push(...r.getAllButtons());
    }
    return t;
  }
  get isContainer() {
    return !1;
  }
}
c(er, "childrenFields", [q.Items]);
Bl([
  O({ name: "Элементы" }),
  ie(() => Q, H.discriminatorOptions)
], er.prototype, "items");
H.addClass(er, "КоманднаяПанель");
he.addElement(er, "CommandBarElement", "КоманднаяПанель");
var $l = Object.defineProperty, Gl = (n, e, t, r) => {
  for (var i = void 0, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = o(e, t, i) || i);
  return i && $l(e, t, i), i;
};
class tr extends gt {
  constructor() {
    super(...arguments);
    c(this, "type", "ГоризонтальнаяГруппа");
    c(this, "elementType", "ГруппаФормы");
    c(this, "elementKind", "ОбычнаяГруппа");
    c(this, "items", []);
  }
  get defaultId() {
    return "Группа";
  }
  get isContainer() {
    return !1;
  }
}
c(tr, "childrenFields", [q.Items]);
Gl([
  O({ name: "Элементы" }),
  ie(() => Q, H.discriminatorOptions)
], tr.prototype, "items");
H.addClass(tr, "ГоризонтальнаяГруппа");
he.addElement(tr, "HorizontalGroupElement", "ГоризонтальнаяГруппа");
var Hl = Object.defineProperty, jl = (n, e, t, r) => {
  for (var i = void 0, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = o(e, t, i) || i);
  return i && Hl(e, t, i), i;
};
class nr extends gt {
  constructor() {
    super(...arguments);
    c(this, "type", "ВертикальнаяГруппа");
    c(this, "elementType", "ГруппаФормы");
    c(this, "elementKind", "ОбычнаяГруппа");
    c(this, "items", []);
  }
  get defaultId() {
    return "Группа";
  }
  get isContainer() {
    return !0;
  }
}
c(nr, "childrenFields", [q.Items]);
jl([
  O({ name: "Элементы" }),
  ie(() => Q, H.discriminatorOptions),
  mt(Qt.transform, { toClassOnly: !0 })
], nr.prototype, "items");
H.addClass(nr, "ВертикальнаяГруппа");
he.addElement(nr, "VerticalGroupElement", "ВертикальнаяГруппа");
var Wl = Object.defineProperty, Yl = (n, e, t, r) => {
  for (var i = void 0, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = o(e, t, i) || i);
  return i && Wl(e, t, i), i;
};
class rr extends gt {
  constructor() {
    super(...arguments);
    c(this, "type", "ОднострочнаяГруппа");
    c(this, "elementType", "ГруппаФормы");
    c(this, "elementKind", "ОбычнаяГруппа");
    c(this, "items", []);
  }
  get defaultId() {
    return "Группа";
  }
  get isContainer() {
    return !1;
  }
}
c(rr, "childrenFields", [q.Items]);
Yl([
  O({ name: "Элементы" }),
  ie(() => Q, H.discriminatorOptions),
  mt(Qt.transform, { toClassOnly: !0 })
], rr.prototype, "items");
H.addClass(rr, "ОднострочнаяГруппа");
he.addElement(rr, "OneLineGroupElement", "ОднострочнаяГруппа");
var Kl = Object.defineProperty, Vl = (n, e, t, r) => {
  for (var i = void 0, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = o(e, t, i) || i);
  return i && Kl(e, t, i), i;
};
class ir extends gt {
  constructor() {
    super(...arguments);
    c(this, "type", "Страница");
    c(this, "elementType", "ГруппаФормы");
    c(this, "elementKind", "Страница");
    c(this, "items", []);
  }
  get defaultId() {
    return "Страница";
  }
  get isContainer() {
    return !0;
  }
}
c(ir, "childrenFields", [q.Items]);
Vl([
  O({ name: "Элементы" }),
  ie(() => Q, H.discriminatorOptions),
  mt(Qt.transform, { toClassOnly: !0 })
], ir.prototype, "items");
H.addClass(ir, "Страница");
he.addElement(ir, "PageElement", "Страница");
var zl = Object.defineProperty, ql = (n, e, t, r) => {
  for (var i = void 0, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = o(e, t, i) || i);
  return i && zl(e, t, i), i;
};
class sr extends gt {
  constructor() {
    super(...arguments);
    c(this, "type", "Страницы");
    c(this, "elementType", "ГруппаФормы");
    c(this, "elementKind", "Страницы");
    c(this, "items", []);
  }
  get defaultId() {
    return "Страницы";
  }
  get isContainer() {
    return !1;
  }
}
c(sr, "childrenFields", [q.Items]);
ql([
  O({ name: "Элементы" }),
  ie(() => Q, H.discriminatorOptions),
  mt(Qt.transform, { toClassOnly: !0 })
], sr.prototype, "items");
H.addClass(sr, "Страницы");
he.addElement(sr, "PagesElement", "Страницы");
var Xl = Object.defineProperty, Ql = (n, e, t, r) => {
  for (var i = void 0, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = o(e, t, i) || i);
  return i && Xl(e, t, i), i;
};
class Ft extends gt {
  constructor() {
    super(...arguments);
    c(this, "type", "ГруппаКолонокТаблицы");
    c(this, "elementType", "ГруппаФормы");
    c(this, "elementKind", "ГруппаКолонок");
    c(this, "items", []);
  }
  get defaultId() {
    return "ГруппаКолонок";
  }
  get isContainer() {
    return !1;
  }
  getAllColumns() {
    const t = [];
    for (const r of this.items)
      r instanceof kt && t.push(r), t.push(...r.getAllColumns());
    return t;
  }
}
c(Ft, "aligmentProperty", "ГоризонтальноеПоложение"), c(Ft, "childrenFields", [q.Items]);
Ql([
  O({ name: "Колонки" }),
  ie(() => Q, H.discriminatorOptions)
], Ft.prototype, "items");
H.addClass(Ft, "ГруппаКолонокТаблицы");
he.addElement(Ft, "TableColumnGroupElement", "ГруппаКолонокТаблицы");
class Fn extends Q {
  constructor() {
    super(...arguments);
    c(this, "type", "ПустойЭлементТаблицы");
  }
  getIdTemplate(t) {
    return "";
  }
  getIdGeneratorQueue() {
    return [];
  }
  get isContainer() {
    return !1;
  }
}
H.addClass(Fn, "ПустойЭлементТаблицы");
he.addElement(Fn, "TableEmptyElement", "ПустойЭлементТаблицы");
class Yr extends Q {
  constructor() {
    super(...arguments);
    c(this, "items", []);
  }
  getIdTemplate(t) {
    return "";
  }
  getIdGeneratorQueue() {
    return [];
  }
  get isContainer() {
    return !0;
  }
}
c(Yr, "childrenFields", [q.Items]);
H.addClass(Yr, "КонтейнерРедактора");
he.addElement(Yr, "EditorContainerElement", "КонтейнерРедактора");
class Zl {
  constructor() {
    c(this, "_cst", new Mt());
    c(this, "cursors", /* @__PURE__ */ new Set());
    c(this, "onChangeContent");
  }
  get cst() {
    return this._cst;
  }
  set cst(e) {
    this._cst = e;
  }
  get attributes() {
    return this.cst.getAttributes();
  }
  getElement(e) {
    return this.cst.findElementByCstPath(e);
  }
  createOrUpdateElement(e, t) {
    e.isNew ? this.createElement(e) : this.updateElement(e), this.afterUpdate({ excludeCursor: t });
  }
  getPathByElementId(e) {
    const t = this.cst.getElementByElementId(e);
    if (t)
      return Ir.getCstPath(t);
  }
  afterUpdate(e) {
    this.generateIds(), this.unregisterDisconnectedCursors(), e.stopPropagation || this.updateCursors(e.excludeCursor), this.onChangeContent?.(this.cst, this.attributes);
  }
  registerCursor(e) {
    this.cursors.add(e), e.onRegisterCursor?.();
  }
  unregisterCursor(e) {
    this.cursors.delete(e), e.onUnregisterCursor?.();
  }
  updateCursors(e) {
    for (const t of this.cursors)
      t !== e && t.format(!1);
  }
  unregisterDisconnectedCursors() {
    for (let e of this.cursors)
      e.isConnected() || this.unregisterCursor(e);
  }
  createElement(e) {
    if (e.item instanceof Mt) throw new Error("FormElement cannot be created");
    if (!e.path) throw new Error("Path is required");
    const t = this.cst.getContainerForNewElement(e.path), i = t.parent.getList(t.parentList);
    if (!i) throw new Error("List not found");
    const s = t.parentListIndex + 1;
    i.splice(s, 0, e.item), this.cst.updateParents();
  }
  updateElement(e) {
    let t = e.item, r = e.path;
    if (t instanceof Mt) {
      this.cst = t;
      return;
    }
    const i = this.cst.getElementPosition(t, r);
    if (!i) return;
    const o = i.parent.getList(i.parentList);
    if (!o) throw new Error("List not found");
    o[i.parentListIndex] = e.item, this.cst.updateParents();
  }
  generateIds() {
    const e = new Cl(), t = this.cst.getAllElements();
    for (let r of t)
      e.add(r);
    e.generate();
  }
}
var js = "".trimEnd || function() {
  return this.replace(/[\s\uFEFF\xA0]+$/, "");
}, Tu = typeof global == "object" && global && global.Object === Object && global, Jl = typeof self == "object" && self && self.Object === Object && self, Ot = Tu || Jl || Function("return this")(), rt = Ot.Symbol, Eu = Object.prototype, eh = Eu.hasOwnProperty, th = Eu.toString, Er = rt ? rt.toStringTag : void 0;
function nh(n) {
  var e = eh.call(n, Er), t = n[Er];
  try {
    n[Er] = void 0;
    var r = !0;
  } catch {
  }
  var i = th.call(n);
  return r && (e ? n[Er] = t : delete n[Er]), i;
}
var rh = Object.prototype, ih = rh.toString;
function sh(n) {
  return ih.call(n);
}
var oh = "[object Null]", ah = "[object Undefined]", Jo = rt ? rt.toStringTag : void 0;
function rn(n) {
  return n == null ? n === void 0 ? ah : oh : Jo && Jo in Object(n) ? nh(n) : sh(n);
}
function ft(n) {
  return n != null && typeof n == "object";
}
var uh = "[object Symbol]";
function Di(n) {
  return typeof n == "symbol" || ft(n) && rn(n) == uh;
}
function Ui(n, e) {
  for (var t = -1, r = n == null ? 0 : n.length, i = Array(r); ++t < r; )
    i[t] = e(n[t], t, n);
  return i;
}
var V = Array.isArray, ea = rt ? rt.prototype : void 0, ta = ea ? ea.toString : void 0;
function Cu(n) {
  if (typeof n == "string")
    return n;
  if (V(n))
    return Ui(n, Cu) + "";
  if (Di(n))
    return ta ? ta.call(n) : "";
  var e = n + "";
  return e == "0" && 1 / n == -1 / 0 ? "-0" : e;
}
var ch = /\s/;
function lh(n) {
  for (var e = n.length; e-- && ch.test(n.charAt(e)); )
    ;
  return e;
}
var hh = /^\s+/;
function dh(n) {
  return n && n.slice(0, lh(n) + 1).replace(hh, "");
}
function it(n) {
  var e = typeof n;
  return n != null && (e == "object" || e == "function");
}
var na = NaN, fh = /^[-+]0x[0-9a-f]+$/i, ph = /^0b[01]+$/i, mh = /^0o[0-7]+$/i, gh = parseInt;
function yh(n) {
  if (typeof n == "number")
    return n;
  if (Di(n))
    return na;
  if (it(n)) {
    var e = typeof n.valueOf == "function" ? n.valueOf() : n;
    n = it(e) ? e + "" : e;
  }
  if (typeof n != "string")
    return n === 0 ? n : +n;
  n = dh(n);
  var t = ph.test(n);
  return t || mh.test(n) ? gh(n.slice(2), t ? 2 : 8) : fh.test(n) ? na : +n;
}
var ra = 1 / 0, Th = 17976931348623157e292;
function Eh(n) {
  if (!n)
    return n === 0 ? n : 0;
  if (n = yh(n), n === ra || n === -ra) {
    var e = n < 0 ? -1 : 1;
    return e * Th;
  }
  return n === n ? n : 0;
}
function Bi(n) {
  var e = Eh(n), t = e % 1;
  return e === e ? t ? e - t : e : 0;
}
function Hn(n) {
  return n;
}
var Ch = "[object AsyncFunction]", Ah = "[object Function]", bh = "[object GeneratorFunction]", wh = "[object Proxy]";
function $t(n) {
  if (!it(n))
    return !1;
  var e = rn(n);
  return e == Ah || e == bh || e == Ch || e == wh;
}
var ls = Ot["__core-js_shared__"], ia = function() {
  var n = /[^.]+$/.exec(ls && ls.keys && ls.keys.IE_PROTO || "");
  return n ? "Symbol(src)_1." + n : "";
}();
function Ih(n) {
  return !!ia && ia in n;
}
var vh = Function.prototype, Oh = vh.toString;
function In(n) {
  if (n != null) {
    try {
      return Oh.call(n);
    } catch {
    }
    try {
      return n + "";
    } catch {
    }
  }
  return "";
}
var _h = /[\\^$.*+?()[\]{}|]/g, xh = /^\[object .+?Constructor\]$/, Rh = Function.prototype, Nh = Object.prototype, Ph = Rh.toString, Lh = Nh.hasOwnProperty, Sh = RegExp(
  "^" + Ph.call(Lh).replace(_h, "\\$&").replace(/hasOwnProperty|(function).*?(?=\\\()| for .+?(?=\\\])/g, "$1.*?") + "$"
);
function Mh(n) {
  if (!it(n) || Ih(n))
    return !1;
  var e = $t(n) ? Sh : xh;
  return e.test(In(n));
}
function kh(n, e) {
  return n?.[e];
}
function vn(n, e) {
  var t = kh(n, e);
  return Mh(t) ? t : void 0;
}
var bs = vn(Ot, "WeakMap"), sa = Object.create, Fh = /* @__PURE__ */ function() {
  function n() {
  }
  return function(e) {
    if (!it(e))
      return {};
    if (sa)
      return sa(e);
    n.prototype = e;
    var t = new n();
    return n.prototype = void 0, t;
  };
}();
function Dh(n, e, t) {
  switch (t.length) {
    case 0:
      return n.call(e);
    case 1:
      return n.call(e, t[0]);
    case 2:
      return n.call(e, t[0], t[1]);
    case 3:
      return n.call(e, t[0], t[1], t[2]);
  }
  return n.apply(e, t);
}
function be() {
}
function Uh(n, e) {
  var t = -1, r = n.length;
  for (e || (e = Array(r)); ++t < r; )
    e[t] = n[t];
  return e;
}
var Bh = 800, $h = 16, Gh = Date.now;
function Hh(n) {
  var e = 0, t = 0;
  return function() {
    var r = Gh(), i = $h - (r - t);
    if (t = r, i > 0) {
      if (++e >= Bh)
        return arguments[0];
    } else
      e = 0;
    return n.apply(void 0, arguments);
  };
}
function jh(n) {
  return function() {
    return n;
  };
}
var Ci = function() {
  try {
    var n = vn(Object, "defineProperty");
    return n({}, "", {}), n;
  } catch {
  }
}(), Wh = Ci ? function(n, e) {
  return Ci(n, "toString", {
    configurable: !0,
    enumerable: !1,
    value: jh(e),
    writable: !0
  });
} : Hn, Yh = Hh(Wh);
function Au(n, e) {
  for (var t = -1, r = n == null ? 0 : n.length; ++t < r && e(n[t], t, n) !== !1; )
    ;
  return n;
}
function bu(n, e, t, r) {
  for (var i = n.length, s = t + -1; ++s < i; )
    if (e(n[s], s, n))
      return s;
  return -1;
}
function Kh(n) {
  return n !== n;
}
function Vh(n, e, t) {
  for (var r = t - 1, i = n.length; ++r < i; )
    if (n[r] === e)
      return r;
  return -1;
}
function Ws(n, e, t) {
  return e === e ? Vh(n, e, t) : bu(n, Kh, t);
}
function wu(n, e) {
  var t = n == null ? 0 : n.length;
  return !!t && Ws(n, e, 0) > -1;
}
var zh = 9007199254740991, qh = /^(?:0|[1-9]\d*)$/;
function $i(n, e) {
  var t = typeof n;
  return e = e ?? zh, !!e && (t == "number" || t != "symbol" && qh.test(n)) && n > -1 && n % 1 == 0 && n < e;
}
function Ys(n, e, t) {
  e == "__proto__" && Ci ? Ci(n, e, {
    configurable: !0,
    enumerable: !0,
    value: t,
    writable: !0
  }) : n[e] = t;
}
function Kr(n, e) {
  return n === e || n !== n && e !== e;
}
var Xh = Object.prototype, Qh = Xh.hasOwnProperty;
function Gi(n, e, t) {
  var r = n[e];
  (!(Qh.call(n, e) && Kr(r, t)) || t === void 0 && !(e in n)) && Ys(n, e, t);
}
function Ks(n, e, t, r) {
  var i = !t;
  t || (t = {});
  for (var s = -1, o = e.length; ++s < o; ) {
    var a = e[s], u = void 0;
    u === void 0 && (u = n[a]), i ? Ys(t, a, u) : Gi(t, a, u);
  }
  return t;
}
var oa = Math.max;
function Zh(n, e, t) {
  return e = oa(e === void 0 ? n.length - 1 : e, 0), function() {
    for (var r = arguments, i = -1, s = oa(r.length - e, 0), o = Array(s); ++i < s; )
      o[i] = r[e + i];
    i = -1;
    for (var a = Array(e + 1); ++i < e; )
      a[i] = r[i];
    return a[e] = t(o), Dh(n, this, a);
  };
}
function Vs(n, e) {
  return Yh(Zh(n, e, Hn), n + "");
}
var Jh = 9007199254740991;
function zs(n) {
  return typeof n == "number" && n > -1 && n % 1 == 0 && n <= Jh;
}
function _t(n) {
  return n != null && zs(n.length) && !$t(n);
}
function Iu(n, e, t) {
  if (!it(t))
    return !1;
  var r = typeof e;
  return (r == "number" ? _t(t) && $i(e, t.length) : r == "string" && e in t) ? Kr(t[e], n) : !1;
}
function ed(n) {
  return Vs(function(e, t) {
    var r = -1, i = t.length, s = i > 1 ? t[i - 1] : void 0, o = i > 2 ? t[2] : void 0;
    for (s = n.length > 3 && typeof s == "function" ? (i--, s) : void 0, o && Iu(t[0], t[1], o) && (s = i < 3 ? void 0 : s, i = 1), e = Object(e); ++r < i; ) {
      var a = t[r];
      a && n(e, a, r, s);
    }
    return e;
  });
}
var td = Object.prototype;
function Vr(n) {
  var e = n && n.constructor, t = typeof e == "function" && e.prototype || td;
  return n === t;
}
function nd(n, e) {
  for (var t = -1, r = Array(n); ++t < n; )
    r[t] = e(t);
  return r;
}
var rd = "[object Arguments]";
function aa(n) {
  return ft(n) && rn(n) == rd;
}
var vu = Object.prototype, id = vu.hasOwnProperty, sd = vu.propertyIsEnumerable, Hi = aa(/* @__PURE__ */ function() {
  return arguments;
}()) ? aa : function(n) {
  return ft(n) && id.call(n, "callee") && !sd.call(n, "callee");
};
function od() {
  return !1;
}
var Ou = typeof exports == "object" && exports && !exports.nodeType && exports, ua = Ou && typeof module == "object" && module && !module.nodeType && module, ad = ua && ua.exports === Ou, ca = ad ? Ot.Buffer : void 0, ud = ca ? ca.isBuffer : void 0, Sr = ud || od, cd = "[object Arguments]", ld = "[object Array]", hd = "[object Boolean]", dd = "[object Date]", fd = "[object Error]", pd = "[object Function]", md = "[object Map]", gd = "[object Number]", yd = "[object Object]", Td = "[object RegExp]", Ed = "[object Set]", Cd = "[object String]", Ad = "[object WeakMap]", bd = "[object ArrayBuffer]", wd = "[object DataView]", Id = "[object Float32Array]", vd = "[object Float64Array]", Od = "[object Int8Array]", _d = "[object Int16Array]", xd = "[object Int32Array]", Rd = "[object Uint8Array]", Nd = "[object Uint8ClampedArray]", Pd = "[object Uint16Array]", Ld = "[object Uint32Array]", re = {};
re[Id] = re[vd] = re[Od] = re[_d] = re[xd] = re[Rd] = re[Nd] = re[Pd] = re[Ld] = !0;
re[cd] = re[ld] = re[bd] = re[hd] = re[wd] = re[dd] = re[fd] = re[pd] = re[md] = re[gd] = re[yd] = re[Td] = re[Ed] = re[Cd] = re[Ad] = !1;
function Sd(n) {
  return ft(n) && zs(n.length) && !!re[rn(n)];
}
function ji(n) {
  return function(e) {
    return n(e);
  };
}
var _u = typeof exports == "object" && exports && !exports.nodeType && exports, xr = _u && typeof module == "object" && module && !module.nodeType && module, Md = xr && xr.exports === _u, hs = Md && Tu.process, Zt = function() {
  try {
    var n = xr && xr.require && xr.require("util").types;
    return n || hs && hs.binding && hs.binding("util");
  } catch {
  }
}(), la = Zt && Zt.isTypedArray, qs = la ? ji(la) : Sd, kd = Object.prototype, Fd = kd.hasOwnProperty;
function xu(n, e) {
  var t = V(n), r = !t && Hi(n), i = !t && !r && Sr(n), s = !t && !r && !i && qs(n), o = t || r || i || s, a = o ? nd(n.length, String) : [], u = a.length;
  for (var l in n)
    (e || Fd.call(n, l)) && !(o && // Safari 9 has enumerable `arguments.length` in strict mode.
    (l == "length" || // Node.js 0.10 has enumerable non-index properties on buffers.
    i && (l == "offset" || l == "parent") || // PhantomJS 2 has enumerable non-index properties on typed arrays.
    s && (l == "buffer" || l == "byteLength" || l == "byteOffset") || // Skip index properties.
    $i(l, u))) && a.push(l);
  return a;
}
function Ru(n, e) {
  return function(t) {
    return n(e(t));
  };
}
var Dd = Ru(Object.keys, Object), Ud = Object.prototype, Bd = Ud.hasOwnProperty;
function Nu(n) {
  if (!Vr(n))
    return Dd(n);
  var e = [];
  for (var t in Object(n))
    Bd.call(n, t) && t != "constructor" && e.push(t);
  return e;
}
function st(n) {
  return _t(n) ? xu(n) : Nu(n);
}
var $d = Object.prototype, Gd = $d.hasOwnProperty, ze = ed(function(n, e) {
  if (Vr(e) || _t(e)) {
    Ks(e, st(e), n);
    return;
  }
  for (var t in e)
    Gd.call(e, t) && Gi(n, t, e[t]);
});
function Hd(n) {
  var e = [];
  if (n != null)
    for (var t in Object(n))
      e.push(t);
  return e;
}
var jd = Object.prototype, Wd = jd.hasOwnProperty;
function Yd(n) {
  if (!it(n))
    return Hd(n);
  var e = Vr(n), t = [];
  for (var r in n)
    r == "constructor" && (e || !Wd.call(n, r)) || t.push(r);
  return t;
}
function Pu(n) {
  return _t(n) ? xu(n, !0) : Yd(n);
}
var Kd = /\.|\[(?:[^[\]]*|(["'])(?:(?!\1)[^\\]|\\.)*?\1)\]/, Vd = /^\w*$/;
function Xs(n, e) {
  if (V(n))
    return !1;
  var t = typeof n;
  return t == "number" || t == "symbol" || t == "boolean" || n == null || Di(n) ? !0 : Vd.test(n) || !Kd.test(n) || e != null && n in Object(e);
}
var Mr = vn(Object, "create");
function zd() {
  this.__data__ = Mr ? Mr(null) : {}, this.size = 0;
}
function qd(n) {
  var e = this.has(n) && delete this.__data__[n];
  return this.size -= e ? 1 : 0, e;
}
var Xd = "__lodash_hash_undefined__", Qd = Object.prototype, Zd = Qd.hasOwnProperty;
function Jd(n) {
  var e = this.__data__;
  if (Mr) {
    var t = e[n];
    return t === Xd ? void 0 : t;
  }
  return Zd.call(e, n) ? e[n] : void 0;
}
var ef = Object.prototype, tf = ef.hasOwnProperty;
function nf(n) {
  var e = this.__data__;
  return Mr ? e[n] !== void 0 : tf.call(e, n);
}
var rf = "__lodash_hash_undefined__";
function sf(n, e) {
  var t = this.__data__;
  return this.size += this.has(n) ? 0 : 1, t[n] = Mr && e === void 0 ? rf : e, this;
}
function Tn(n) {
  var e = -1, t = n == null ? 0 : n.length;
  for (this.clear(); ++e < t; ) {
    var r = n[e];
    this.set(r[0], r[1]);
  }
}
Tn.prototype.clear = zd;
Tn.prototype.delete = qd;
Tn.prototype.get = Jd;
Tn.prototype.has = nf;
Tn.prototype.set = sf;
function of() {
  this.__data__ = [], this.size = 0;
}
function Wi(n, e) {
  for (var t = n.length; t--; )
    if (Kr(n[t][0], e))
      return t;
  return -1;
}
var af = Array.prototype, uf = af.splice;
function cf(n) {
  var e = this.__data__, t = Wi(e, n);
  if (t < 0)
    return !1;
  var r = e.length - 1;
  return t == r ? e.pop() : uf.call(e, t, 1), --this.size, !0;
}
function lf(n) {
  var e = this.__data__, t = Wi(e, n);
  return t < 0 ? void 0 : e[t][1];
}
function hf(n) {
  return Wi(this.__data__, n) > -1;
}
function df(n, e) {
  var t = this.__data__, r = Wi(t, n);
  return r < 0 ? (++this.size, t.push([n, e])) : t[r][1] = e, this;
}
function Gt(n) {
  var e = -1, t = n == null ? 0 : n.length;
  for (this.clear(); ++e < t; ) {
    var r = n[e];
    this.set(r[0], r[1]);
  }
}
Gt.prototype.clear = of;
Gt.prototype.delete = cf;
Gt.prototype.get = lf;
Gt.prototype.has = hf;
Gt.prototype.set = df;
var kr = vn(Ot, "Map");
function ff() {
  this.size = 0, this.__data__ = {
    hash: new Tn(),
    map: new (kr || Gt)(),
    string: new Tn()
  };
}
function pf(n) {
  var e = typeof n;
  return e == "string" || e == "number" || e == "symbol" || e == "boolean" ? n !== "__proto__" : n === null;
}
function Yi(n, e) {
  var t = n.__data__;
  return pf(e) ? t[typeof e == "string" ? "string" : "hash"] : t.map;
}
function mf(n) {
  var e = Yi(this, n).delete(n);
  return this.size -= e ? 1 : 0, e;
}
function gf(n) {
  return Yi(this, n).get(n);
}
function yf(n) {
  return Yi(this, n).has(n);
}
function Tf(n, e) {
  var t = Yi(this, n), r = t.size;
  return t.set(n, e), this.size += t.size == r ? 0 : 1, this;
}
function Ht(n) {
  var e = -1, t = n == null ? 0 : n.length;
  for (this.clear(); ++e < t; ) {
    var r = n[e];
    this.set(r[0], r[1]);
  }
}
Ht.prototype.clear = ff;
Ht.prototype.delete = mf;
Ht.prototype.get = gf;
Ht.prototype.has = yf;
Ht.prototype.set = Tf;
var Ef = "Expected a function";
function Qs(n, e) {
  if (typeof n != "function" || e != null && typeof e != "function")
    throw new TypeError(Ef);
  var t = function() {
    var r = arguments, i = e ? e.apply(this, r) : r[0], s = t.cache;
    if (s.has(i))
      return s.get(i);
    var o = n.apply(this, r);
    return t.cache = s.set(i, o) || s, o;
  };
  return t.cache = new (Qs.Cache || Ht)(), t;
}
Qs.Cache = Ht;
var Cf = 500;
function Af(n) {
  var e = Qs(n, function(r) {
    return t.size === Cf && t.clear(), r;
  }), t = e.cache;
  return e;
}
var bf = /[^.[\]]+|\[(?:(-?\d+(?:\.\d+)?)|(["'])((?:(?!\2)[^\\]|\\.)*?)\2)\]|(?=(?:\.|\[\])(?:\.|\[\]|$))/g, wf = /\\(\\)?/g, If = Af(function(n) {
  var e = [];
  return n.charCodeAt(0) === 46 && e.push(""), n.replace(bf, function(t, r, i, s) {
    e.push(i ? s.replace(wf, "$1") : r || t);
  }), e;
});
function vf(n) {
  return n == null ? "" : Cu(n);
}
function Ki(n, e) {
  return V(n) ? n : Xs(n, e) ? [n] : If(vf(n));
}
function zr(n) {
  if (typeof n == "string" || Di(n))
    return n;
  var e = n + "";
  return e == "0" && 1 / n == -1 / 0 ? "-0" : e;
}
function Zs(n, e) {
  e = Ki(e, n);
  for (var t = 0, r = e.length; n != null && t < r; )
    n = n[zr(e[t++])];
  return t && t == r ? n : void 0;
}
function Of(n, e, t) {
  var r = n == null ? void 0 : Zs(n, e);
  return r === void 0 ? t : r;
}
function Js(n, e) {
  for (var t = -1, r = e.length, i = n.length; ++t < r; )
    n[i + t] = e[t];
  return n;
}
var ha = rt ? rt.isConcatSpreadable : void 0;
function _f(n) {
  return V(n) || Hi(n) || !!(ha && n && n[ha]);
}
function eo(n, e, t, r, i) {
  var s = -1, o = n.length;
  for (t || (t = _f), i || (i = []); ++s < o; ) {
    var a = n[s];
    t(a) ? Js(i, a) : r || (i[i.length] = a);
  }
  return i;
}
function ht(n) {
  var e = n == null ? 0 : n.length;
  return e ? eo(n) : [];
}
var Lu = Ru(Object.getPrototypeOf, Object);
function Su(n, e, t) {
  var r = -1, i = n.length;
  e < 0 && (e = -e > i ? 0 : i + e), t = t > i ? i : t, t < 0 && (t += i), i = e > t ? 0 : t - e >>> 0, e >>>= 0;
  for (var s = Array(i); ++r < i; )
    s[r] = n[r + e];
  return s;
}
function xf(n, e, t, r) {
  var i = -1, s = n == null ? 0 : n.length;
  for (r && s && (t = n[++i]); ++i < s; )
    t = e(t, n[i], i, n);
  return t;
}
function Rf() {
  this.__data__ = new Gt(), this.size = 0;
}
function Nf(n) {
  var e = this.__data__, t = e.delete(n);
  return this.size = e.size, t;
}
function Pf(n) {
  return this.__data__.get(n);
}
function Lf(n) {
  return this.__data__.has(n);
}
var Sf = 200;
function Mf(n, e) {
  var t = this.__data__;
  if (t instanceof Gt) {
    var r = t.__data__;
    if (!kr || r.length < Sf - 1)
      return r.push([n, e]), this.size = ++t.size, this;
    t = this.__data__ = new Ht(r);
  }
  return t.set(n, e), this.size = t.size, this;
}
function It(n) {
  var e = this.__data__ = new Gt(n);
  this.size = e.size;
}
It.prototype.clear = Rf;
It.prototype.delete = Nf;
It.prototype.get = Pf;
It.prototype.has = Lf;
It.prototype.set = Mf;
function kf(n, e) {
  return n && Ks(e, st(e), n);
}
var Mu = typeof exports == "object" && exports && !exports.nodeType && exports, da = Mu && typeof module == "object" && module && !module.nodeType && module, Ff = da && da.exports === Mu, fa = Ff ? Ot.Buffer : void 0, pa = fa ? fa.allocUnsafe : void 0;
function Df(n, e) {
  var t = n.length, r = pa ? pa(t) : new n.constructor(t);
  return n.copy(r), r;
}
function to(n, e) {
  for (var t = -1, r = n == null ? 0 : n.length, i = 0, s = []; ++t < r; ) {
    var o = n[t];
    e(o, t, n) && (s[i++] = o);
  }
  return s;
}
function ku() {
  return [];
}
var Uf = Object.prototype, Bf = Uf.propertyIsEnumerable, ma = Object.getOwnPropertySymbols, no = ma ? function(n) {
  return n == null ? [] : (n = Object(n), to(ma(n), function(e) {
    return Bf.call(n, e);
  }));
} : ku;
function $f(n, e) {
  return Ks(n, no(n), e);
}
var Gf = Object.getOwnPropertySymbols, Hf = Gf ? function(n) {
  for (var e = []; n; )
    Js(e, no(n)), n = Lu(n);
  return e;
} : ku;
function Fu(n, e, t) {
  var r = e(n);
  return V(n) ? r : Js(r, t(n));
}
function ws(n) {
  return Fu(n, st, no);
}
function jf(n) {
  return Fu(n, Pu, Hf);
}
var Is = vn(Ot, "DataView"), vs = vn(Ot, "Promise"), Dn = vn(Ot, "Set"), ga = "[object Map]", Wf = "[object Object]", ya = "[object Promise]", Ta = "[object Set]", Ea = "[object WeakMap]", Ca = "[object DataView]", Yf = In(Is), Kf = In(kr), Vf = In(vs), zf = In(Dn), qf = In(bs), tt = rn;
(Is && tt(new Is(new ArrayBuffer(1))) != Ca || kr && tt(new kr()) != ga || vs && tt(vs.resolve()) != ya || Dn && tt(new Dn()) != Ta || bs && tt(new bs()) != Ea) && (tt = function(n) {
  var e = rn(n), t = e == Wf ? n.constructor : void 0, r = t ? In(t) : "";
  if (r)
    switch (r) {
      case Yf:
        return Ca;
      case Kf:
        return ga;
      case Vf:
        return ya;
      case zf:
        return Ta;
      case qf:
        return Ea;
    }
  return e;
});
var Xf = Object.prototype, Qf = Xf.hasOwnProperty;
function Zf(n) {
  var e = n.length, t = new n.constructor(e);
  return e && typeof n[0] == "string" && Qf.call(n, "index") && (t.index = n.index, t.input = n.input), t;
}
var Ai = Ot.Uint8Array;
function Jf(n) {
  var e = new n.constructor(n.byteLength);
  return new Ai(e).set(new Ai(n)), e;
}
function ep(n, e) {
  var t = n.buffer;
  return new n.constructor(t, n.byteOffset, n.byteLength);
}
var tp = /\w*$/;
function np(n) {
  var e = new n.constructor(n.source, tp.exec(n));
  return e.lastIndex = n.lastIndex, e;
}
var Aa = rt ? rt.prototype : void 0, ba = Aa ? Aa.valueOf : void 0;
function rp(n) {
  return ba ? Object(ba.call(n)) : {};
}
function ip(n, e) {
  var t = n.buffer;
  return new n.constructor(t, n.byteOffset, n.length);
}
var sp = "[object Boolean]", op = "[object Date]", ap = "[object Map]", up = "[object Number]", cp = "[object RegExp]", lp = "[object Set]", hp = "[object String]", dp = "[object Symbol]", fp = "[object ArrayBuffer]", pp = "[object DataView]", mp = "[object Float32Array]", gp = "[object Float64Array]", yp = "[object Int8Array]", Tp = "[object Int16Array]", Ep = "[object Int32Array]", Cp = "[object Uint8Array]", Ap = "[object Uint8ClampedArray]", bp = "[object Uint16Array]", wp = "[object Uint32Array]";
function Ip(n, e, t) {
  var r = n.constructor;
  switch (e) {
    case fp:
      return Jf(n);
    case sp:
    case op:
      return new r(+n);
    case pp:
      return ep(n);
    case mp:
    case gp:
    case yp:
    case Tp:
    case Ep:
    case Cp:
    case Ap:
    case bp:
    case wp:
      return ip(n);
    case ap:
      return new r();
    case up:
    case hp:
      return new r(n);
    case cp:
      return np(n);
    case lp:
      return new r();
    case dp:
      return rp(n);
  }
}
function vp(n) {
  return typeof n.constructor == "function" && !Vr(n) ? Fh(Lu(n)) : {};
}
var Op = "[object Map]";
function _p(n) {
  return ft(n) && tt(n) == Op;
}
var wa = Zt && Zt.isMap, xp = wa ? ji(wa) : _p, Rp = "[object Set]";
function Np(n) {
  return ft(n) && tt(n) == Rp;
}
var Ia = Zt && Zt.isSet, Pp = Ia ? ji(Ia) : Np, Du = "[object Arguments]", Lp = "[object Array]", Sp = "[object Boolean]", Mp = "[object Date]", kp = "[object Error]", Uu = "[object Function]", Fp = "[object GeneratorFunction]", Dp = "[object Map]", Up = "[object Number]", Bu = "[object Object]", Bp = "[object RegExp]", $p = "[object Set]", Gp = "[object String]", Hp = "[object Symbol]", jp = "[object WeakMap]", Wp = "[object ArrayBuffer]", Yp = "[object DataView]", Kp = "[object Float32Array]", Vp = "[object Float64Array]", zp = "[object Int8Array]", qp = "[object Int16Array]", Xp = "[object Int32Array]", Qp = "[object Uint8Array]", Zp = "[object Uint8ClampedArray]", Jp = "[object Uint16Array]", em = "[object Uint32Array]", ee = {};
ee[Du] = ee[Lp] = ee[Wp] = ee[Yp] = ee[Sp] = ee[Mp] = ee[Kp] = ee[Vp] = ee[zp] = ee[qp] = ee[Xp] = ee[Dp] = ee[Up] = ee[Bu] = ee[Bp] = ee[$p] = ee[Gp] = ee[Hp] = ee[Qp] = ee[Zp] = ee[Jp] = ee[em] = !0;
ee[kp] = ee[Uu] = ee[jp] = !1;
function fi(n, e, t, r, i, s) {
  var o;
  if (o !== void 0)
    return o;
  if (!it(n))
    return n;
  var a = V(n);
  if (a)
    return o = Zf(n), Uh(n, o);
  var u = tt(n), l = u == Uu || u == Fp;
  if (Sr(n))
    return Df(n);
  if (u == Bu || u == Du || l && !i)
    return o = l ? {} : vp(n), $f(n, kf(o, n));
  if (!ee[u])
    return i ? n : {};
  o = Ip(n, u), s || (s = new It());
  var h = s.get(n);
  if (h)
    return h;
  s.set(n, o), Pp(n) ? n.forEach(function(A) {
    o.add(fi(A, e, t, A, n, s));
  }) : xp(n) && n.forEach(function(A, w) {
    o.set(w, fi(A, e, t, w, n, s));
  });
  var d = ws, f = a ? void 0 : d(n);
  return Au(f || n, function(A, w) {
    f && (w = A, A = n[w]), Gi(o, w, fi(A, e, t, w, n, s));
  }), o;
}
var tm = 4;
function Ne(n) {
  return fi(n, tm);
}
function qr(n) {
  for (var e = -1, t = n == null ? 0 : n.length, r = 0, i = []; ++e < t; ) {
    var s = n[e];
    s && (i[r++] = s);
  }
  return i;
}
var nm = "__lodash_hash_undefined__";
function rm(n) {
  return this.__data__.set(n, nm), this;
}
function im(n) {
  return this.__data__.has(n);
}
function jn(n) {
  var e = -1, t = n == null ? 0 : n.length;
  for (this.__data__ = new Ht(); ++e < t; )
    this.add(n[e]);
}
jn.prototype.add = jn.prototype.push = rm;
jn.prototype.has = im;
function $u(n, e) {
  for (var t = -1, r = n == null ? 0 : n.length; ++t < r; )
    if (e(n[t], t, n))
      return !0;
  return !1;
}
function ro(n, e) {
  return n.has(e);
}
var sm = 1, om = 2;
function Gu(n, e, t, r, i, s) {
  var o = t & sm, a = n.length, u = e.length;
  if (a != u && !(o && u > a))
    return !1;
  var l = s.get(n), h = s.get(e);
  if (l && h)
    return l == e && h == n;
  var d = -1, f = !0, A = t & om ? new jn() : void 0;
  for (s.set(n, e), s.set(e, n); ++d < a; ) {
    var w = n[d], N = e[d];
    if (r)
      var y = o ? r(N, w, d, e, n, s) : r(w, N, d, n, e, s);
    if (y !== void 0) {
      if (y)
        continue;
      f = !1;
      break;
    }
    if (A) {
      if (!$u(e, function(T, C) {
        if (!ro(A, C) && (w === T || i(w, T, t, r, s)))
          return A.push(C);
      })) {
        f = !1;
        break;
      }
    } else if (!(w === N || i(w, N, t, r, s))) {
      f = !1;
      break;
    }
  }
  return s.delete(n), s.delete(e), f;
}
function am(n) {
  var e = -1, t = Array(n.size);
  return n.forEach(function(r, i) {
    t[++e] = [i, r];
  }), t;
}
function io(n) {
  var e = -1, t = Array(n.size);
  return n.forEach(function(r) {
    t[++e] = r;
  }), t;
}
var um = 1, cm = 2, lm = "[object Boolean]", hm = "[object Date]", dm = "[object Error]", fm = "[object Map]", pm = "[object Number]", mm = "[object RegExp]", gm = "[object Set]", ym = "[object String]", Tm = "[object Symbol]", Em = "[object ArrayBuffer]", Cm = "[object DataView]", va = rt ? rt.prototype : void 0, ds = va ? va.valueOf : void 0;
function Am(n, e, t, r, i, s, o) {
  switch (t) {
    case Cm:
      if (n.byteLength != e.byteLength || n.byteOffset != e.byteOffset)
        return !1;
      n = n.buffer, e = e.buffer;
    case Em:
      return !(n.byteLength != e.byteLength || !s(new Ai(n), new Ai(e)));
    case lm:
    case hm:
    case pm:
      return Kr(+n, +e);
    case dm:
      return n.name == e.name && n.message == e.message;
    case mm:
    case ym:
      return n == e + "";
    case fm:
      var a = am;
    case gm:
      var u = r & um;
      if (a || (a = io), n.size != e.size && !u)
        return !1;
      var l = o.get(n);
      if (l)
        return l == e;
      r |= cm, o.set(n, e);
      var h = Gu(a(n), a(e), r, i, s, o);
      return o.delete(n), h;
    case Tm:
      if (ds)
        return ds.call(n) == ds.call(e);
  }
  return !1;
}
var bm = 1, wm = Object.prototype, Im = wm.hasOwnProperty;
function vm(n, e, t, r, i, s) {
  var o = t & bm, a = ws(n), u = a.length, l = ws(e), h = l.length;
  if (u != h && !o)
    return !1;
  for (var d = u; d--; ) {
    var f = a[d];
    if (!(o ? f in e : Im.call(e, f)))
      return !1;
  }
  var A = s.get(n), w = s.get(e);
  if (A && w)
    return A == e && w == n;
  var N = !0;
  s.set(n, e), s.set(e, n);
  for (var y = o; ++d < u; ) {
    f = a[d];
    var T = n[f], C = e[f];
    if (r)
      var E = o ? r(C, T, f, e, n, s) : r(T, C, f, n, e, s);
    if (!(E === void 0 ? T === C || i(T, C, t, r, s) : E)) {
      N = !1;
      break;
    }
    y || (y = f == "constructor");
  }
  if (N && !y) {
    var I = n.constructor, P = e.constructor;
    I != P && "constructor" in n && "constructor" in e && !(typeof I == "function" && I instanceof I && typeof P == "function" && P instanceof P) && (N = !1);
  }
  return s.delete(n), s.delete(e), N;
}
var Om = 1, Oa = "[object Arguments]", _a = "[object Array]", ui = "[object Object]", _m = Object.prototype, xa = _m.hasOwnProperty;
function xm(n, e, t, r, i, s) {
  var o = V(n), a = V(e), u = o ? _a : tt(n), l = a ? _a : tt(e);
  u = u == Oa ? ui : u, l = l == Oa ? ui : l;
  var h = u == ui, d = l == ui, f = u == l;
  if (f && Sr(n)) {
    if (!Sr(e))
      return !1;
    o = !0, h = !1;
  }
  if (f && !h)
    return s || (s = new It()), o || qs(n) ? Gu(n, e, t, r, i, s) : Am(n, e, u, t, r, i, s);
  if (!(t & Om)) {
    var A = h && xa.call(n, "__wrapped__"), w = d && xa.call(e, "__wrapped__");
    if (A || w) {
      var N = A ? n.value() : n, y = w ? e.value() : e;
      return s || (s = new It()), i(N, y, t, r, s);
    }
  }
  return f ? (s || (s = new It()), vm(n, e, t, r, i, s)) : !1;
}
function so(n, e, t, r, i) {
  return n === e ? !0 : n == null || e == null || !ft(n) && !ft(e) ? n !== n && e !== e : xm(n, e, t, r, so, i);
}
var Rm = 1, Nm = 2;
function Pm(n, e, t, r) {
  var i = t.length, s = i;
  if (n == null)
    return !s;
  for (n = Object(n); i--; ) {
    var o = t[i];
    if (o[2] ? o[1] !== n[o[0]] : !(o[0] in n))
      return !1;
  }
  for (; ++i < s; ) {
    o = t[i];
    var a = o[0], u = n[a], l = o[1];
    if (o[2]) {
      if (u === void 0 && !(a in n))
        return !1;
    } else {
      var h = new It(), d;
      if (!(d === void 0 ? so(l, u, Rm | Nm, r, h) : d))
        return !1;
    }
  }
  return !0;
}
function Hu(n) {
  return n === n && !it(n);
}
function Lm(n) {
  for (var e = st(n), t = e.length; t--; ) {
    var r = e[t], i = n[r];
    e[t] = [r, i, Hu(i)];
  }
  return e;
}
function ju(n, e) {
  return function(t) {
    return t == null ? !1 : t[n] === e && (e !== void 0 || n in Object(t));
  };
}
function Sm(n) {
  var e = Lm(n);
  return e.length == 1 && e[0][2] ? ju(e[0][0], e[0][1]) : function(t) {
    return t === n || Pm(t, n, e);
  };
}
function Mm(n, e) {
  return n != null && e in Object(n);
}
function Wu(n, e, t) {
  e = Ki(e, n);
  for (var r = -1, i = e.length, s = !1; ++r < i; ) {
    var o = zr(e[r]);
    if (!(s = n != null && t(n, o)))
      break;
    n = n[o];
  }
  return s || ++r != i ? s : (i = n == null ? 0 : n.length, !!i && zs(i) && $i(o, i) && (V(n) || Hi(n)));
}
function km(n, e) {
  return n != null && Wu(n, e, Mm);
}
var Fm = 1, Dm = 2;
function Um(n, e) {
  return Xs(n) && Hu(e) ? ju(zr(n), e) : function(t) {
    var r = Of(t, n);
    return r === void 0 && r === e ? km(t, n) : so(e, r, Fm | Dm);
  };
}
function Bm(n) {
  return function(e) {
    return e?.[n];
  };
}
function $m(n) {
  return function(e) {
    return Zs(e, n);
  };
}
function Gm(n) {
  return Xs(n) ? Bm(zr(n)) : $m(n);
}
function xt(n) {
  return typeof n == "function" ? n : n == null ? Hn : typeof n == "object" ? V(n) ? Um(n[0], n[1]) : Sm(n) : Gm(n);
}
function Hm(n, e, t, r) {
  for (var i = -1, s = n == null ? 0 : n.length; ++i < s; ) {
    var o = n[i];
    e(r, o, t(o), n);
  }
  return r;
}
function jm(n) {
  return function(e, t, r) {
    for (var i = -1, s = Object(e), o = r(e), a = o.length; a--; ) {
      var u = o[++i];
      if (t(s[u], u, s) === !1)
        break;
    }
    return e;
  };
}
var Wm = jm();
function Ym(n, e) {
  return n && Wm(n, e, st);
}
function Km(n, e) {
  return function(t, r) {
    if (t == null)
      return t;
    if (!_t(t))
      return n(t, r);
    for (var i = t.length, s = -1, o = Object(t); ++s < i && r(o[s], s, o) !== !1; )
      ;
    return t;
  };
}
var On = Km(Ym);
function Vm(n, e, t, r) {
  return On(n, function(i, s, o) {
    e(r, i, t(i), o);
  }), r;
}
function zm(n, e) {
  return function(t, r) {
    var i = V(t) ? Hm : Vm, s = e ? e() : {};
    return i(t, n, xt(r), s);
  };
}
var Yu = Object.prototype, qm = Yu.hasOwnProperty, oo = Vs(function(n, e) {
  n = Object(n);
  var t = -1, r = e.length, i = r > 2 ? e[2] : void 0;
  for (i && Iu(e[0], e[1], i) && (r = 1); ++t < r; )
    for (var s = e[t], o = Pu(s), a = -1, u = o.length; ++a < u; ) {
      var l = o[a], h = n[l];
      (h === void 0 || Kr(h, Yu[l]) && !qm.call(n, l)) && (n[l] = s[l]);
    }
  return n;
});
function Ra(n) {
  return ft(n) && _t(n);
}
var Xm = 200;
function Qm(n, e, t, r) {
  var i = -1, s = wu, o = !0, a = n.length, u = [], l = e.length;
  if (!a)
    return u;
  e.length >= Xm && (s = ro, o = !1, e = new jn(e));
  e:
    for (; ++i < a; ) {
      var h = n[i], d = h;
      if (h = h !== 0 ? h : 0, o && d === d) {
        for (var f = l; f--; )
          if (e[f] === d)
            continue e;
        u.push(h);
      } else s(e, d, r) || u.push(h);
    }
  return u;
}
var Vi = Vs(function(n, e) {
  return Ra(n) ? Qm(n, eo(e, 1, Ra, !0)) : [];
});
function Wn(n) {
  var e = n == null ? 0 : n.length;
  return e ? n[e - 1] : void 0;
}
function Re(n, e, t) {
  var r = n == null ? 0 : n.length;
  return r ? (e = e === void 0 ? 1 : Bi(e), Su(n, e < 0 ? 0 : e, r)) : [];
}
function Fr(n, e, t) {
  var r = n == null ? 0 : n.length;
  return r ? (e = e === void 0 ? 1 : Bi(e), e = r - e, Su(n, 0, e < 0 ? 0 : e)) : [];
}
function Zm(n) {
  return typeof n == "function" ? n : Hn;
}
function F(n, e) {
  var t = V(n) ? Au : On;
  return t(n, Zm(e));
}
function Jm(n, e) {
  for (var t = -1, r = n == null ? 0 : n.length; ++t < r; )
    if (!e(n[t], t, n))
      return !1;
  return !0;
}
function eg(n, e) {
  var t = !0;
  return On(n, function(r, i, s) {
    return t = !!e(r, i, s), t;
  }), t;
}
function dt(n, e, t) {
  var r = V(n) ? Jm : eg;
  return r(n, xt(e));
}
function Ku(n, e) {
  var t = [];
  return On(n, function(r, i, s) {
    e(r, i, s) && t.push(r);
  }), t;
}
function at(n, e) {
  var t = V(n) ? to : Ku;
  return t(n, xt(e));
}
function tg(n) {
  return function(e, t, r) {
    var i = Object(e);
    if (!_t(e)) {
      var s = xt(t);
      e = st(e), t = function(a) {
        return s(i[a], a, i);
      };
    }
    var o = n(e, t, r);
    return o > -1 ? i[s ? e[o] : o] : void 0;
  };
}
var ng = Math.max;
function rg(n, e, t) {
  var r = n == null ? 0 : n.length;
  if (!r)
    return -1;
  var i = t == null ? 0 : Bi(t);
  return i < 0 && (i = ng(r + i, 0)), bu(n, xt(e), i);
}
var Yn = tg(rg);
function pt(n) {
  return n && n.length ? n[0] : void 0;
}
function ig(n, e) {
  var t = -1, r = _t(n) ? Array(n.length) : [];
  return On(n, function(i, s, o) {
    r[++t] = e(i, s, o);
  }), r;
}
function L(n, e) {
  var t = V(n) ? Ui : ig;
  return t(n, xt(e));
}
function nt(n, e) {
  return eo(L(n, e));
}
var sg = Object.prototype, og = sg.hasOwnProperty, ag = zm(function(n, e, t) {
  og.call(n, t) ? n[t].push(e) : Ys(n, t, [e]);
}), ug = Object.prototype, cg = ug.hasOwnProperty;
function lg(n, e) {
  return n != null && cg.call(n, e);
}
function S(n, e) {
  return n != null && Wu(n, e, lg);
}
var hg = "[object String]";
function Ye(n) {
  return typeof n == "string" || !V(n) && ft(n) && rn(n) == hg;
}
function dg(n, e) {
  return Ui(e, function(t) {
    return n[t];
  });
}
function Ie(n) {
  return n == null ? [] : dg(n, st(n));
}
var fg = Math.max;
function Ge(n, e, t, r) {
  n = _t(n) ? n : Ie(n), t = t ? Bi(t) : 0;
  var i = n.length;
  return t < 0 && (t = fg(i + t, 0)), Ye(n) ? t <= i && n.indexOf(e, t) > -1 : !!i && Ws(n, e, t) > -1;
}
function Na(n, e, t) {
  var r = n == null ? 0 : n.length;
  if (!r)
    return -1;
  var i = 0;
  return Ws(n, e, i);
}
var pg = "[object Map]", mg = "[object Set]", gg = Object.prototype, yg = gg.hasOwnProperty;
function te(n) {
  if (n == null)
    return !0;
  if (_t(n) && (V(n) || typeof n == "string" || typeof n.splice == "function" || Sr(n) || qs(n) || Hi(n)))
    return !n.length;
  var e = tt(n);
  if (e == pg || e == mg)
    return !n.size;
  if (Vr(n))
    return !Nu(n).length;
  for (var t in n)
    if (yg.call(n, t))
      return !1;
  return !0;
}
var Tg = "[object RegExp]";
function Eg(n) {
  return ft(n) && rn(n) == Tg;
}
var Pa = Zt && Zt.isRegExp, Dt = Pa ? ji(Pa) : Eg;
function Ut(n) {
  return n === void 0;
}
var Cg = "Expected a function";
function Ag(n) {
  if (typeof n != "function")
    throw new TypeError(Cg);
  return function() {
    var e = arguments;
    switch (e.length) {
      case 0:
        return !n.call(this);
      case 1:
        return !n.call(this, e[0]);
      case 2:
        return !n.call(this, e[0], e[1]);
      case 3:
        return !n.call(this, e[0], e[1], e[2]);
    }
    return !n.apply(this, e);
  };
}
function bg(n, e, t, r) {
  if (!it(n))
    return n;
  e = Ki(e, n);
  for (var i = -1, s = e.length, o = s - 1, a = n; a != null && ++i < s; ) {
    var u = zr(e[i]), l = t;
    if (u === "__proto__" || u === "constructor" || u === "prototype")
      return n;
    if (i != o) {
      var h = a[u];
      l = void 0, l === void 0 && (l = it(h) ? h : $i(e[i + 1]) ? [] : {});
    }
    Gi(a, u, l), a = a[u];
  }
  return n;
}
function wg(n, e, t) {
  for (var r = -1, i = e.length, s = {}; ++r < i; ) {
    var o = e[r], a = Zs(n, o);
    t(a, o) && bg(s, Ki(o, n), a);
  }
  return s;
}
function yt(n, e) {
  if (n == null)
    return {};
  var t = Ui(jf(n), function(r) {
    return [r];
  });
  return e = xt(e), wg(n, t, function(r, i) {
    return e(r, i[0]);
  });
}
function Ig(n, e, t, r, i) {
  return i(n, function(s, o, a) {
    t = r ? (r = !1, s) : e(t, s, o, a);
  }), t;
}
function qe(n, e, t) {
  var r = V(n) ? xf : Ig, i = arguments.length < 3;
  return r(n, xt(e), t, i, On);
}
function zi(n, e) {
  var t = V(n) ? to : Ku;
  return t(n, Ag(xt(e)));
}
function vg(n, e) {
  var t;
  return On(n, function(r, i, s) {
    return t = e(r, i, s), !t;
  }), !!t;
}
function Vu(n, e, t) {
  var r = V(n) ? $u : vg;
  return r(n, xt(e));
}
var Og = 1 / 0, _g = Dn && 1 / io(new Dn([, -0]))[1] == Og ? function(n) {
  return new Dn(n);
} : be, xg = 200;
function Rg(n, e, t) {
  var r = -1, i = wu, s = n.length, o = !0, a = [], u = a;
  if (s >= xg) {
    var l = _g(n);
    if (l)
      return io(l);
    o = !1, i = ro, u = new jn();
  } else
    u = a;
  e:
    for (; ++r < s; ) {
      var h = n[r], d = h;
      if (h = h !== 0 ? h : 0, o && d === d) {
        for (var f = u.length; f--; )
          if (u[f] === d)
            continue e;
        a.push(h);
      } else i(u, d, t) || (u !== a && u.push(d), a.push(h));
    }
  return a;
}
function ao(n) {
  return n && n.length ? Rg(n) : [];
}
function Os(n) {
  console && console.error && console.error(`Error: ${n}`);
}
function zu(n) {
  console && console.warn && console.warn(`Warning: ${n}`);
}
function qu(n) {
  const e = (/* @__PURE__ */ new Date()).getTime(), t = n();
  return { time: (/* @__PURE__ */ new Date()).getTime() - e, value: t };
}
function Xu(n) {
  function e() {
  }
  e.prototype = n;
  const t = new e();
  function r() {
    return typeof t.bar;
  }
  return r(), r(), n;
}
function Ng(n) {
  return Pg(n) ? n.LABEL : n.name;
}
function Pg(n) {
  return Ye(n.LABEL) && n.LABEL !== "";
}
class Rt {
  get definition() {
    return this._definition;
  }
  set definition(e) {
    this._definition = e;
  }
  constructor(e) {
    this._definition = e;
  }
  accept(e) {
    e.visit(this), F(this.definition, (t) => {
      t.accept(e);
    });
  }
}
class Xe extends Rt {
  constructor(e) {
    super([]), this.idx = 1, ze(this, yt(e, (t) => t !== void 0));
  }
  set definition(e) {
  }
  get definition() {
    return this.referencedRule !== void 0 ? this.referencedRule.definition : [];
  }
  accept(e) {
    e.visit(this);
  }
}
class or extends Rt {
  constructor(e) {
    super(e.definition), this.orgText = "", ze(this, yt(e, (t) => t !== void 0));
  }
}
class Ke extends Rt {
  constructor(e) {
    super(e.definition), this.ignoreAmbiguities = !1, ze(this, yt(e, (t) => t !== void 0));
  }
}
class We extends Rt {
  constructor(e) {
    super(e.definition), this.idx = 1, ze(this, yt(e, (t) => t !== void 0));
  }
}
class Nt extends Rt {
  constructor(e) {
    super(e.definition), this.idx = 1, ze(this, yt(e, (t) => t !== void 0));
  }
}
class Pt extends Rt {
  constructor(e) {
    super(e.definition), this.idx = 1, ze(this, yt(e, (t) => t !== void 0));
  }
}
class ve extends Rt {
  constructor(e) {
    super(e.definition), this.idx = 1, ze(this, yt(e, (t) => t !== void 0));
  }
}
class Tt extends Rt {
  constructor(e) {
    super(e.definition), this.idx = 1, ze(this, yt(e, (t) => t !== void 0));
  }
}
class Et extends Rt {
  get definition() {
    return this._definition;
  }
  set definition(e) {
    this._definition = e;
  }
  constructor(e) {
    super(e.definition), this.idx = 1, this.ignoreAmbiguities = !1, this.hasPredicates = !1, ze(this, yt(e, (t) => t !== void 0));
  }
}
class oe {
  constructor(e) {
    this.idx = 1, ze(this, yt(e, (t) => t !== void 0));
  }
  accept(e) {
    e.visit(this);
  }
}
function Lg(n) {
  return L(n, pi);
}
function pi(n) {
  function e(t) {
    return L(t, pi);
  }
  if (n instanceof Xe) {
    const t = {
      type: "NonTerminal",
      name: n.nonTerminalName,
      idx: n.idx
    };
    return Ye(n.label) && (t.label = n.label), t;
  } else {
    if (n instanceof Ke)
      return {
        type: "Alternative",
        definition: e(n.definition)
      };
    if (n instanceof We)
      return {
        type: "Option",
        idx: n.idx,
        definition: e(n.definition)
      };
    if (n instanceof Nt)
      return {
        type: "RepetitionMandatory",
        idx: n.idx,
        definition: e(n.definition)
      };
    if (n instanceof Pt)
      return {
        type: "RepetitionMandatoryWithSeparator",
        idx: n.idx,
        separator: pi(new oe({ terminalType: n.separator })),
        definition: e(n.definition)
      };
    if (n instanceof Tt)
      return {
        type: "RepetitionWithSeparator",
        idx: n.idx,
        separator: pi(new oe({ terminalType: n.separator })),
        definition: e(n.definition)
      };
    if (n instanceof ve)
      return {
        type: "Repetition",
        idx: n.idx,
        definition: e(n.definition)
      };
    if (n instanceof Et)
      return {
        type: "Alternation",
        idx: n.idx,
        definition: e(n.definition)
      };
    if (n instanceof oe) {
      const t = {
        type: "Terminal",
        name: n.terminalType.name,
        label: Ng(n.terminalType),
        idx: n.idx
      };
      Ye(n.label) && (t.terminalLabel = n.label);
      const r = n.terminalType.PATTERN;
      return n.terminalType.PATTERN && (t.pattern = Dt(r) ? r.source : r), t;
    } else {
      if (n instanceof or)
        return {
          type: "Rule",
          name: n.name,
          orgText: n.orgText,
          definition: e(n.definition)
        };
      throw Error("non exhaustive match");
    }
  }
}
class ar {
  visit(e) {
    const t = e;
    switch (t.constructor) {
      case Xe:
        return this.visitNonTerminal(t);
      case Ke:
        return this.visitAlternative(t);
      case We:
        return this.visitOption(t);
      case Nt:
        return this.visitRepetitionMandatory(t);
      case Pt:
        return this.visitRepetitionMandatoryWithSeparator(t);
      case Tt:
        return this.visitRepetitionWithSeparator(t);
      case ve:
        return this.visitRepetition(t);
      case Et:
        return this.visitAlternation(t);
      case oe:
        return this.visitTerminal(t);
      case or:
        return this.visitRule(t);
      /* c8 ignore next 2 */
      default:
        throw Error("non exhaustive match");
    }
  }
  /* c8 ignore next */
  visitNonTerminal(e) {
  }
  /* c8 ignore next */
  visitAlternative(e) {
  }
  /* c8 ignore next */
  visitOption(e) {
  }
  /* c8 ignore next */
  visitRepetition(e) {
  }
  /* c8 ignore next */
  visitRepetitionMandatory(e) {
  }
  /* c8 ignore next 3 */
  visitRepetitionMandatoryWithSeparator(e) {
  }
  /* c8 ignore next */
  visitRepetitionWithSeparator(e) {
  }
  /* c8 ignore next */
  visitAlternation(e) {
  }
  /* c8 ignore next */
  visitTerminal(e) {
  }
  /* c8 ignore next */
  visitRule(e) {
  }
}
function Sg(n) {
  return n instanceof Ke || n instanceof We || n instanceof ve || n instanceof Nt || n instanceof Pt || n instanceof Tt || n instanceof oe || n instanceof or;
}
function bi(n, e = []) {
  return n instanceof We || n instanceof ve || n instanceof Tt ? !0 : n instanceof Et ? Vu(n.definition, (r) => bi(r, e)) : n instanceof Xe && Ge(e, n) ? !1 : n instanceof Rt ? (n instanceof Xe && e.push(n), dt(n.definition, (r) => bi(r, e))) : !1;
}
function Mg(n) {
  return n instanceof Et;
}
function At(n) {
  if (n instanceof Xe)
    return "SUBRULE";
  if (n instanceof We)
    return "OPTION";
  if (n instanceof Et)
    return "OR";
  if (n instanceof Nt)
    return "AT_LEAST_ONE";
  if (n instanceof Pt)
    return "AT_LEAST_ONE_SEP";
  if (n instanceof Tt)
    return "MANY_SEP";
  if (n instanceof ve)
    return "MANY";
  if (n instanceof oe)
    return "CONSUME";
  throw Error("non exhaustive match");
}
class qi {
  walk(e, t = []) {
    F(e.definition, (r, i) => {
      const s = Re(e.definition, i + 1);
      if (r instanceof Xe)
        this.walkProdRef(r, s, t);
      else if (r instanceof oe)
        this.walkTerminal(r, s, t);
      else if (r instanceof Ke)
        this.walkFlat(r, s, t);
      else if (r instanceof We)
        this.walkOption(r, s, t);
      else if (r instanceof Nt)
        this.walkAtLeastOne(r, s, t);
      else if (r instanceof Pt)
        this.walkAtLeastOneSep(r, s, t);
      else if (r instanceof Tt)
        this.walkManySep(r, s, t);
      else if (r instanceof ve)
        this.walkMany(r, s, t);
      else if (r instanceof Et)
        this.walkOr(r, s, t);
      else
        throw Error("non exhaustive match");
    });
  }
  walkTerminal(e, t, r) {
  }
  walkProdRef(e, t, r) {
  }
  walkFlat(e, t, r) {
    const i = t.concat(r);
    this.walk(e, i);
  }
  walkOption(e, t, r) {
    const i = t.concat(r);
    this.walk(e, i);
  }
  walkAtLeastOne(e, t, r) {
    const i = [
      new We({ definition: e.definition })
    ].concat(t, r);
    this.walk(e, i);
  }
  walkAtLeastOneSep(e, t, r) {
    const i = La(e, t, r);
    this.walk(e, i);
  }
  walkMany(e, t, r) {
    const i = [
      new We({ definition: e.definition })
    ].concat(t, r);
    this.walk(e, i);
  }
  walkManySep(e, t, r) {
    const i = La(e, t, r);
    this.walk(e, i);
  }
  walkOr(e, t, r) {
    const i = t.concat(r);
    F(e.definition, (s) => {
      const o = new Ke({ definition: [s] });
      this.walk(o, i);
    });
  }
}
function La(n, e, t) {
  return [
    new We({
      definition: [
        new oe({ terminalType: n.separator })
      ].concat(n.definition)
    })
  ].concat(e, t);
}
function Xr(n) {
  if (n instanceof Xe)
    return Xr(n.referencedRule);
  if (n instanceof oe)
    return Dg(n);
  if (Sg(n))
    return kg(n);
  if (Mg(n))
    return Fg(n);
  throw Error("non exhaustive match");
}
function kg(n) {
  let e = [];
  const t = n.definition;
  let r = 0, i = t.length > r, s, o = !0;
  for (; i && o; )
    s = t[r], o = bi(s), e = e.concat(Xr(s)), r = r + 1, i = t.length > r;
  return ao(e);
}
function Fg(n) {
  const e = L(n.definition, (t) => Xr(t));
  return ao(ht(e));
}
function Dg(n) {
  return [n.terminalType];
}
const Qu = "_~IN~_";
class Ug extends qi {
  constructor(e) {
    super(), this.topProd = e, this.follows = {};
  }
  startWalking() {
    return this.walk(this.topProd), this.follows;
  }
  walkTerminal(e, t, r) {
  }
  walkProdRef(e, t, r) {
    const i = $g(e.referencedRule, e.idx) + this.topProd.name, s = t.concat(r), o = new Ke({ definition: s }), a = Xr(o);
    this.follows[i] = a;
  }
}
function Bg(n) {
  const e = {};
  return F(n, (t) => {
    const r = new Ug(t).startWalking();
    ze(e, r);
  }), e;
}
function $g(n, e) {
  return n.name + e + Qu;
}
function D(n) {
  return n.charCodeAt(0);
}
function fs(n, e) {
  Array.isArray(n) ? n.forEach(function(t) {
    e.push(t);
  }) : e.push(n);
}
function Cr(n, e) {
  if (n[e] === !0)
    throw "duplicate flag " + e;
  n[e], n[e] = !0;
}
function Sn(n) {
  if (n === void 0)
    throw Error("Internal Error - Should never get here!");
  return !0;
}
function Gg() {
  throw Error("Internal Error - Should never get here!");
}
function Sa(n) {
  return n.type === "Character";
}
const wi = [];
for (let n = D("0"); n <= D("9"); n++)
  wi.push(n);
const Ii = [D("_")].concat(wi);
for (let n = D("a"); n <= D("z"); n++)
  Ii.push(n);
for (let n = D("A"); n <= D("Z"); n++)
  Ii.push(n);
const Ma = [
  D(" "),
  D("\f"),
  D(`
`),
  D("\r"),
  D("	"),
  D("\v"),
  D("	"),
  D(" "),
  D(" "),
  D(" "),
  D(" "),
  D(" "),
  D(" "),
  D(" "),
  D(" "),
  D(" "),
  D(" "),
  D(" "),
  D(" "),
  D(" "),
  D("\u2028"),
  D("\u2029"),
  D(" "),
  D(" "),
  D("　"),
  D("\uFEFF")
], Hg = /[0-9a-fA-F]/, ci = /[0-9]/, jg = /[1-9]/;
class Wg {
  constructor() {
    this.idx = 0, this.input = "", this.groupIdx = 0;
  }
  saveState() {
    return {
      idx: this.idx,
      input: this.input,
      groupIdx: this.groupIdx
    };
  }
  restoreState(e) {
    this.idx = e.idx, this.input = e.input, this.groupIdx = e.groupIdx;
  }
  pattern(e) {
    this.idx = 0, this.input = e, this.groupIdx = 0, this.consumeChar("/");
    const t = this.disjunction();
    this.consumeChar("/");
    const r = {
      type: "Flags",
      loc: { begin: this.idx, end: e.length },
      global: !1,
      ignoreCase: !1,
      multiLine: !1,
      unicode: !1,
      sticky: !1
    };
    for (; this.isRegExpFlag(); )
      switch (this.popChar()) {
        case "g":
          Cr(r, "global");
          break;
        case "i":
          Cr(r, "ignoreCase");
          break;
        case "m":
          Cr(r, "multiLine");
          break;
        case "u":
          Cr(r, "unicode");
          break;
        case "y":
          Cr(r, "sticky");
          break;
      }
    if (this.idx !== this.input.length)
      throw Error("Redundant input: " + this.input.substring(this.idx));
    return {
      type: "Pattern",
      flags: r,
      value: t,
      loc: this.loc(0)
    };
  }
  disjunction() {
    const e = [], t = this.idx;
    for (e.push(this.alternative()); this.peekChar() === "|"; )
      this.consumeChar("|"), e.push(this.alternative());
    return { type: "Disjunction", value: e, loc: this.loc(t) };
  }
  alternative() {
    const e = [], t = this.idx;
    for (; this.isTerm(); )
      e.push(this.term());
    return { type: "Alternative", value: e, loc: this.loc(t) };
  }
  term() {
    return this.isAssertion() ? this.assertion() : this.atom();
  }
  assertion() {
    const e = this.idx;
    switch (this.popChar()) {
      case "^":
        return {
          type: "StartAnchor",
          loc: this.loc(e)
        };
      case "$":
        return { type: "EndAnchor", loc: this.loc(e) };
      // '\b' or '\B'
      case "\\":
        switch (this.popChar()) {
          case "b":
            return {
              type: "WordBoundary",
              loc: this.loc(e)
            };
          case "B":
            return {
              type: "NonWordBoundary",
              loc: this.loc(e)
            };
        }
        throw Error("Invalid Assertion Escape");
      // '(?=' or '(?!'
      case "(":
        this.consumeChar("?");
        let t;
        switch (this.popChar()) {
          case "=":
            t = "Lookahead";
            break;
          case "!":
            t = "NegativeLookahead";
            break;
        }
        Sn(t);
        const r = this.disjunction();
        return this.consumeChar(")"), {
          type: t,
          value: r,
          loc: this.loc(e)
        };
    }
    return Gg();
  }
  quantifier(e = !1) {
    let t;
    const r = this.idx;
    switch (this.popChar()) {
      case "*":
        t = {
          atLeast: 0,
          atMost: 1 / 0
        };
        break;
      case "+":
        t = {
          atLeast: 1,
          atMost: 1 / 0
        };
        break;
      case "?":
        t = {
          atLeast: 0,
          atMost: 1
        };
        break;
      case "{":
        const i = this.integerIncludingZero();
        switch (this.popChar()) {
          case "}":
            t = {
              atLeast: i,
              atMost: i
            };
            break;
          case ",":
            let s;
            this.isDigit() ? (s = this.integerIncludingZero(), t = {
              atLeast: i,
              atMost: s
            }) : t = {
              atLeast: i,
              atMost: 1 / 0
            }, this.consumeChar("}");
            break;
        }
        if (e === !0 && t === void 0)
          return;
        Sn(t);
        break;
    }
    if (!(e === !0 && t === void 0) && Sn(t))
      return this.peekChar(0) === "?" ? (this.consumeChar("?"), t.greedy = !1) : t.greedy = !0, t.type = "Quantifier", t.loc = this.loc(r), t;
  }
  atom() {
    let e;
    const t = this.idx;
    switch (this.peekChar()) {
      case ".":
        e = this.dotAll();
        break;
      case "\\":
        e = this.atomEscape();
        break;
      case "[":
        e = this.characterClass();
        break;
      case "(":
        e = this.group();
        break;
    }
    if (e === void 0 && this.isPatternCharacter() && (e = this.patternCharacter()), Sn(e))
      return e.loc = this.loc(t), this.isQuantifier() && (e.quantifier = this.quantifier()), e;
  }
  dotAll() {
    return this.consumeChar("."), {
      type: "Set",
      complement: !0,
      value: [D(`
`), D("\r"), D("\u2028"), D("\u2029")]
    };
  }
  atomEscape() {
    switch (this.consumeChar("\\"), this.peekChar()) {
      case "1":
      case "2":
      case "3":
      case "4":
      case "5":
      case "6":
      case "7":
      case "8":
      case "9":
        return this.decimalEscapeAtom();
      case "d":
      case "D":
      case "s":
      case "S":
      case "w":
      case "W":
        return this.characterClassEscape();
      case "f":
      case "n":
      case "r":
      case "t":
      case "v":
        return this.controlEscapeAtom();
      case "c":
        return this.controlLetterEscapeAtom();
      case "0":
        return this.nulCharacterAtom();
      case "x":
        return this.hexEscapeSequenceAtom();
      case "u":
        return this.regExpUnicodeEscapeSequenceAtom();
      default:
        return this.identityEscapeAtom();
    }
  }
  decimalEscapeAtom() {
    return { type: "GroupBackReference", value: this.positiveInteger() };
  }
  characterClassEscape() {
    let e, t = !1;
    switch (this.popChar()) {
      case "d":
        e = wi;
        break;
      case "D":
        e = wi, t = !0;
        break;
      case "s":
        e = Ma;
        break;
      case "S":
        e = Ma, t = !0;
        break;
      case "w":
        e = Ii;
        break;
      case "W":
        e = Ii, t = !0;
        break;
    }
    if (Sn(e))
      return { type: "Set", value: e, complement: t };
  }
  controlEscapeAtom() {
    let e;
    switch (this.popChar()) {
      case "f":
        e = D("\f");
        break;
      case "n":
        e = D(`
`);
        break;
      case "r":
        e = D("\r");
        break;
      case "t":
        e = D("	");
        break;
      case "v":
        e = D("\v");
        break;
    }
    if (Sn(e))
      return { type: "Character", value: e };
  }
  controlLetterEscapeAtom() {
    this.consumeChar("c");
    const e = this.popChar();
    if (/[a-zA-Z]/.test(e) === !1)
      throw Error("Invalid ");
    return { type: "Character", value: e.toUpperCase().charCodeAt(0) - 64 };
  }
  nulCharacterAtom() {
    return this.consumeChar("0"), { type: "Character", value: D("\0") };
  }
  hexEscapeSequenceAtom() {
    return this.consumeChar("x"), this.parseHexDigits(2);
  }
  regExpUnicodeEscapeSequenceAtom() {
    return this.consumeChar("u"), this.parseHexDigits(4);
  }
  identityEscapeAtom() {
    const e = this.popChar();
    return { type: "Character", value: D(e) };
  }
  classPatternCharacterAtom() {
    switch (this.peekChar()) {
      // istanbul ignore next
      case `
`:
      // istanbul ignore next
      case "\r":
      // istanbul ignore next
      case "\u2028":
      // istanbul ignore next
      case "\u2029":
      // istanbul ignore next
      case "\\":
      // istanbul ignore next
      case "]":
        throw Error("TBD");
      default:
        const e = this.popChar();
        return { type: "Character", value: D(e) };
    }
  }
  characterClass() {
    const e = [];
    let t = !1;
    for (this.consumeChar("["), this.peekChar(0) === "^" && (this.consumeChar("^"), t = !0); this.isClassAtom(); ) {
      const r = this.classAtom();
      if (r.type, Sa(r) && this.isRangeDash()) {
        this.consumeChar("-");
        const i = this.classAtom();
        if (i.type, Sa(i)) {
          if (i.value < r.value)
            throw Error("Range out of order in character class");
          e.push({ from: r.value, to: i.value });
        } else
          fs(r.value, e), e.push(D("-")), fs(i.value, e);
      } else
        fs(r.value, e);
    }
    return this.consumeChar("]"), { type: "Set", complement: t, value: e };
  }
  classAtom() {
    switch (this.peekChar()) {
      // istanbul ignore next
      case "]":
      // istanbul ignore next
      case `
`:
      // istanbul ignore next
      case "\r":
      // istanbul ignore next
      case "\u2028":
      // istanbul ignore next
      case "\u2029":
        throw Error("TBD");
      case "\\":
        return this.classEscape();
      default:
        return this.classPatternCharacterAtom();
    }
  }
  classEscape() {
    switch (this.consumeChar("\\"), this.peekChar()) {
      // Matches a backspace.
      // (Not to be confused with \b word boundary outside characterClass)
      case "b":
        return this.consumeChar("b"), { type: "Character", value: D("\b") };
      case "d":
      case "D":
      case "s":
      case "S":
      case "w":
      case "W":
        return this.characterClassEscape();
      case "f":
      case "n":
      case "r":
      case "t":
      case "v":
        return this.controlEscapeAtom();
      case "c":
        return this.controlLetterEscapeAtom();
      case "0":
        return this.nulCharacterAtom();
      case "x":
        return this.hexEscapeSequenceAtom();
      case "u":
        return this.regExpUnicodeEscapeSequenceAtom();
      default:
        return this.identityEscapeAtom();
    }
  }
  group() {
    let e = !0;
    switch (this.consumeChar("("), this.peekChar(0)) {
      case "?":
        this.consumeChar("?"), this.consumeChar(":"), e = !1;
        break;
      default:
        this.groupIdx++;
        break;
    }
    const t = this.disjunction();
    this.consumeChar(")");
    const r = {
      type: "Group",
      capturing: e,
      value: t
    };
    return e && (r.idx = this.groupIdx), r;
  }
  positiveInteger() {
    let e = this.popChar();
    if (jg.test(e) === !1)
      throw Error("Expecting a positive integer");
    for (; ci.test(this.peekChar(0)); )
      e += this.popChar();
    return parseInt(e, 10);
  }
  integerIncludingZero() {
    let e = this.popChar();
    if (ci.test(e) === !1)
      throw Error("Expecting an integer");
    for (; ci.test(this.peekChar(0)); )
      e += this.popChar();
    return parseInt(e, 10);
  }
  patternCharacter() {
    const e = this.popChar();
    switch (e) {
      // istanbul ignore next
      case `
`:
      // istanbul ignore next
      case "\r":
      // istanbul ignore next
      case "\u2028":
      // istanbul ignore next
      case "\u2029":
      // istanbul ignore next
      case "^":
      // istanbul ignore next
      case "$":
      // istanbul ignore next
      case "\\":
      // istanbul ignore next
      case ".":
      // istanbul ignore next
      case "*":
      // istanbul ignore next
      case "+":
      // istanbul ignore next
      case "?":
      // istanbul ignore next
      case "(":
      // istanbul ignore next
      case ")":
      // istanbul ignore next
      case "[":
      // istanbul ignore next
      case "|":
        throw Error("TBD");
      default:
        return { type: "Character", value: D(e) };
    }
  }
  isRegExpFlag() {
    switch (this.peekChar(0)) {
      case "g":
      case "i":
      case "m":
      case "u":
      case "y":
        return !0;
      default:
        return !1;
    }
  }
  isRangeDash() {
    return this.peekChar() === "-" && this.isClassAtom(1);
  }
  isDigit() {
    return ci.test(this.peekChar(0));
  }
  isClassAtom(e = 0) {
    switch (this.peekChar(e)) {
      case "]":
      case `
`:
      case "\r":
      case "\u2028":
      case "\u2029":
        return !1;
      default:
        return !0;
    }
  }
  isTerm() {
    return this.isAtom() || this.isAssertion();
  }
  isAtom() {
    if (this.isPatternCharacter())
      return !0;
    switch (this.peekChar(0)) {
      case ".":
      case "\\":
      // atomEscape
      case "[":
      // characterClass
      // TODO: isAtom must be called before isAssertion - disambiguate
      case "(":
        return !0;
      default:
        return !1;
    }
  }
  isAssertion() {
    switch (this.peekChar(0)) {
      case "^":
      case "$":
        return !0;
      // '\b' or '\B'
      case "\\":
        switch (this.peekChar(1)) {
          case "b":
          case "B":
            return !0;
          default:
            return !1;
        }
      // '(?=' or '(?!'
      case "(":
        return this.peekChar(1) === "?" && (this.peekChar(2) === "=" || this.peekChar(2) === "!");
      default:
        return !1;
    }
  }
  isQuantifier() {
    const e = this.saveState();
    try {
      return this.quantifier(!0) !== void 0;
    } catch {
      return !1;
    } finally {
      this.restoreState(e);
    }
  }
  isPatternCharacter() {
    switch (this.peekChar()) {
      case "^":
      case "$":
      case "\\":
      case ".":
      case "*":
      case "+":
      case "?":
      case "(":
      case ")":
      case "[":
      case "|":
      case "/":
      case `
`:
      case "\r":
      case "\u2028":
      case "\u2029":
        return !1;
      default:
        return !0;
    }
  }
  parseHexDigits(e) {
    let t = "";
    for (let i = 0; i < e; i++) {
      const s = this.popChar();
      if (Hg.test(s) === !1)
        throw Error("Expecting a HexDecimal digits");
      t += s;
    }
    return { type: "Character", value: parseInt(t, 16) };
  }
  peekChar(e = 0) {
    return this.input[this.idx + e];
  }
  popChar() {
    const e = this.peekChar(0);
    return this.consumeChar(void 0), e;
  }
  consumeChar(e) {
    if (e !== void 0 && this.input[this.idx] !== e)
      throw Error("Expected: '" + e + "' but found: '" + this.input[this.idx] + "' at offset: " + this.idx);
    if (this.idx >= this.input.length)
      throw Error("Unexpected end of input");
    this.idx++;
  }
  loc(e) {
    return { begin: e, end: this.idx };
  }
}
class uo {
  visitChildren(e) {
    for (const t in e) {
      const r = e[t];
      e.hasOwnProperty(t) && (r.type !== void 0 ? this.visit(r) : Array.isArray(r) && r.forEach((i) => {
        this.visit(i);
      }, this));
    }
  }
  visit(e) {
    switch (e.type) {
      case "Pattern":
        this.visitPattern(e);
        break;
      case "Flags":
        this.visitFlags(e);
        break;
      case "Disjunction":
        this.visitDisjunction(e);
        break;
      case "Alternative":
        this.visitAlternative(e);
        break;
      case "StartAnchor":
        this.visitStartAnchor(e);
        break;
      case "EndAnchor":
        this.visitEndAnchor(e);
        break;
      case "WordBoundary":
        this.visitWordBoundary(e);
        break;
      case "NonWordBoundary":
        this.visitNonWordBoundary(e);
        break;
      case "Lookahead":
        this.visitLookahead(e);
        break;
      case "NegativeLookahead":
        this.visitNegativeLookahead(e);
        break;
      case "Character":
        this.visitCharacter(e);
        break;
      case "Set":
        this.visitSet(e);
        break;
      case "Group":
        this.visitGroup(e);
        break;
      case "GroupBackReference":
        this.visitGroupBackReference(e);
        break;
      case "Quantifier":
        this.visitQuantifier(e);
        break;
    }
    this.visitChildren(e);
  }
  visitPattern(e) {
  }
  visitFlags(e) {
  }
  visitDisjunction(e) {
  }
  visitAlternative(e) {
  }
  // Assertion
  visitStartAnchor(e) {
  }
  visitEndAnchor(e) {
  }
  visitWordBoundary(e) {
  }
  visitNonWordBoundary(e) {
  }
  visitLookahead(e) {
  }
  visitNegativeLookahead(e) {
  }
  // atoms
  visitCharacter(e) {
  }
  visitSet(e) {
  }
  visitGroup(e) {
  }
  visitGroupBackReference(e) {
  }
  visitQuantifier(e) {
  }
}
let mi = {};
const Yg = new Wg();
function Xi(n) {
  const e = n.toString();
  if (mi.hasOwnProperty(e))
    return mi[e];
  {
    const t = Yg.pattern(e);
    return mi[e] = t, t;
  }
}
function Kg() {
  mi = {};
}
const Zu = "Complement Sets are not supported for first char optimization", vi = `Unable to use "first char" lexer optimizations:
`;
function Vg(n, e = !1) {
  try {
    const t = Xi(n);
    return _s(t.value, {}, t.flags.ignoreCase);
  } catch (t) {
    if (t.message === Zu)
      e && zu(`${vi}	Unable to optimize: < ${n.toString()} >
	Complement Sets cannot be automatically optimized.
	This will disable the lexer's first char optimizations.
	See: https://chevrotain.io/docs/guide/resolving_lexer_errors.html#COMPLEMENT for details.`);
    else {
      let r = "";
      e && (r = `
	This will disable the lexer's first char optimizations.
	See: https://chevrotain.io/docs/guide/resolving_lexer_errors.html#REGEXP_PARSING for details.`), Os(`${vi}
	Failed parsing: < ${n.toString()} >
	Using the @chevrotain/regexp-to-ast library
	Please open an issue at: https://github.com/chevrotain/chevrotain/issues` + r);
    }
  }
  return [];
}
function _s(n, e, t) {
  switch (n.type) {
    case "Disjunction":
      for (let i = 0; i < n.value.length; i++)
        _s(n.value[i], e, t);
      break;
    case "Alternative":
      const r = n.value;
      for (let i = 0; i < r.length; i++) {
        const s = r[i];
        switch (s.type) {
          case "EndAnchor":
          // A group back reference cannot affect potential starting char.
          // because if a back reference is the first production than automatically
          // the group being referenced has had to come BEFORE so its codes have already been added
          case "GroupBackReference":
          // assertions do not affect potential starting codes
          case "Lookahead":
          case "NegativeLookahead":
          case "StartAnchor":
          case "WordBoundary":
          case "NonWordBoundary":
            continue;
        }
        const o = s;
        switch (o.type) {
          case "Character":
            li(o.value, e, t);
            break;
          case "Set":
            if (o.complement === !0)
              throw Error(Zu);
            F(o.value, (u) => {
              if (typeof u == "number")
                li(u, e, t);
              else {
                const l = u;
                if (t === !0)
                  for (let h = l.from; h <= l.to; h++)
                    li(h, e, t);
                else {
                  for (let h = l.from; h <= l.to && h < Or; h++)
                    li(h, e, t);
                  if (l.to >= Or) {
                    const h = l.from >= Or ? l.from : Or, d = l.to, f = Jt(h), A = Jt(d);
                    for (let w = f; w <= A; w++)
                      e[w] = w;
                  }
                }
              }
            });
            break;
          case "Group":
            _s(o.value, e, t);
            break;
          /* istanbul ignore next */
          default:
            throw Error("Non Exhaustive Match");
        }
        const a = o.quantifier !== void 0 && o.quantifier.atLeast === 0;
        if (
          // A group may be optional due to empty contents /(?:)/
          // or if everything inside it is optional /((a)?)/
          o.type === "Group" && xs(o) === !1 || // If this term is not a group it may only be optional if it has an optional quantifier
          o.type !== "Group" && a === !1
        )
          break;
      }
      break;
    /* istanbul ignore next */
    default:
      throw Error("non exhaustive match!");
  }
  return Ie(e);
}
function li(n, e, t) {
  const r = Jt(n);
  e[r] = r, t === !0 && zg(n, e);
}
function zg(n, e) {
  const t = String.fromCharCode(n), r = t.toUpperCase();
  if (r !== t) {
    const i = Jt(r.charCodeAt(0));
    e[i] = i;
  } else {
    const i = t.toLowerCase();
    if (i !== t) {
      const s = Jt(i.charCodeAt(0));
      e[s] = s;
    }
  }
}
function ka(n, e) {
  return Yn(n.value, (t) => {
    if (typeof t == "number")
      return Ge(e, t);
    {
      const r = t;
      return Yn(e, (i) => r.from <= i && i <= r.to) !== void 0;
    }
  });
}
function xs(n) {
  const e = n.quantifier;
  return e && e.atLeast === 0 ? !0 : n.value ? V(n.value) ? dt(n.value, xs) : xs(n.value) : !1;
}
class qg extends uo {
  constructor(e) {
    super(), this.targetCharCodes = e, this.found = !1;
  }
  visitChildren(e) {
    if (this.found !== !0) {
      switch (e.type) {
        case "Lookahead":
          this.visitLookahead(e);
          return;
        case "NegativeLookahead":
          this.visitNegativeLookahead(e);
          return;
      }
      super.visitChildren(e);
    }
  }
  visitCharacter(e) {
    Ge(this.targetCharCodes, e.value) && (this.found = !0);
  }
  visitSet(e) {
    e.complement ? ka(e, this.targetCharCodes) === void 0 && (this.found = !0) : ka(e, this.targetCharCodes) !== void 0 && (this.found = !0);
  }
}
function co(n, e) {
  if (e instanceof RegExp) {
    const t = Xi(e), r = new qg(n);
    return r.visit(t), r.found;
  } else
    return Yn(e, (t) => Ge(n, t.charCodeAt(0))) !== void 0;
}
const En = "PATTERN", vr = "defaultMode", hi = "modes";
let Ju = typeof new RegExp("(?:)").sticky == "boolean";
function Xg(n, e) {
  e = oo(e, {
    useSticky: Ju,
    debug: !1,
    safeMode: !1,
    positionTracking: "full",
    lineTerminatorCharacters: ["\r", `
`],
    tracer: (C, E) => E()
  });
  const t = e.tracer;
  t("initCharCodeToOptimizedIndexMap", () => {
    Ey();
  });
  let r;
  t("Reject Lexer.NA", () => {
    r = zi(n, (C) => C[En] === $.NA);
  });
  let i = !1, s;
  t("Transform Patterns", () => {
    i = !1, s = L(r, (C) => {
      const E = C[En];
      if (Dt(E)) {
        const I = E.source;
        return I.length === 1 && // only these regExp meta characters which can appear in a length one regExp
        I !== "^" && I !== "$" && I !== "." && !E.ignoreCase ? I : I.length === 2 && I[0] === "\\" && // not a meta character
        !Ge([
          "d",
          "D",
          "s",
          "S",
          "t",
          "r",
          "n",
          "t",
          "0",
          "c",
          "b",
          "B",
          "f",
          "v",
          "w",
          "W"
        ], I[1]) ? I[1] : e.useSticky ? Da(E) : Fa(E);
      } else {
        if ($t(E))
          return i = !0, { exec: E };
        if (typeof E == "object")
          return i = !0, E;
        if (typeof E == "string") {
          if (E.length === 1)
            return E;
          {
            const I = E.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"), P = new RegExp(I);
            return e.useSticky ? Da(P) : Fa(P);
          }
        } else
          throw Error("non exhaustive match");
      }
    });
  });
  let o, a, u, l, h;
  t("misc mapping", () => {
    o = L(r, (C) => C.tokenTypeIdx), a = L(r, (C) => {
      const E = C.GROUP;
      if (E !== $.SKIPPED) {
        if (Ye(E))
          return E;
        if (Ut(E))
          return !1;
        throw Error("non exhaustive match");
      }
    }), u = L(r, (C) => {
      const E = C.LONGER_ALT;
      if (E)
        return V(E) ? L(E, (P) => Na(r, P)) : [Na(r, E)];
    }), l = L(r, (C) => C.PUSH_MODE), h = L(r, (C) => S(C, "POP_MODE"));
  });
  let d;
  t("Line Terminator Handling", () => {
    const C = nc(e.lineTerminatorCharacters);
    d = L(r, (E) => !1), e.positionTracking !== "onlyOffset" && (d = L(r, (E) => S(E, "LINE_BREAKS") ? !!E.LINE_BREAKS : tc(E, C) === !1 && co(C, E.PATTERN)));
  });
  let f, A, w, N;
  t("Misc Mapping #2", () => {
    f = L(r, ec), A = L(s, gy), w = qe(r, (C, E) => {
      const I = E.GROUP;
      return Ye(I) && I !== $.SKIPPED && (C[I] = []), C;
    }, {}), N = L(s, (C, E) => ({
      pattern: s[E],
      longerAlt: u[E],
      canLineTerminator: d[E],
      isCustom: f[E],
      short: A[E],
      group: a[E],
      push: l[E],
      pop: h[E],
      tokenTypeIdx: o[E],
      tokenType: r[E]
    }));
  });
  let y = !0, T = [];
  return e.safeMode || t("First Char Optimization", () => {
    T = qe(r, (C, E, I) => {
      if (typeof E.PATTERN == "string") {
        const P = E.PATTERN.charCodeAt(0), Y = Jt(P);
        ps(C, Y, N[I]);
      } else if (V(E.START_CHARS_HINT)) {
        let P;
        F(E.START_CHARS_HINT, (Y) => {
          const Ee = typeof Y == "string" ? Y.charCodeAt(0) : Y, J = Jt(Ee);
          P !== J && (P = J, ps(C, J, N[I]));
        });
      } else if (Dt(E.PATTERN))
        if (E.PATTERN.unicode)
          y = !1, e.ensureOptimizations && Os(`${vi}	Unable to analyze < ${E.PATTERN.toString()} > pattern.
	The regexp unicode flag is not currently supported by the regexp-to-ast library.
	This will disable the lexer's first char optimizations.
	For details See: https://chevrotain.io/docs/guide/resolving_lexer_errors.html#UNICODE_OPTIMIZE`);
        else {
          const P = Vg(E.PATTERN, e.ensureOptimizations);
          te(P) && (y = !1), F(P, (Y) => {
            ps(C, Y, N[I]);
          });
        }
      else
        e.ensureOptimizations && Os(`${vi}	TokenType: <${E.name}> is using a custom token pattern without providing <start_chars_hint> parameter.
	This will disable the lexer's first char optimizations.
	For details See: https://chevrotain.io/docs/guide/resolving_lexer_errors.html#CUSTOM_OPTIMIZE`), y = !1;
      return C;
    }, []);
  }), {
    emptyGroups: w,
    patternIdxToConfig: N,
    charCodeToPatternIdxToConfig: T,
    hasCustom: i,
    canBeOptimized: y
  };
}
function Qg(n, e) {
  let t = [];
  const r = Jg(n);
  t = t.concat(r.errors);
  const i = ey(r.valid), s = i.valid;
  return t = t.concat(i.errors), t = t.concat(Zg(s)), t = t.concat(uy(s)), t = t.concat(cy(s, e)), t = t.concat(ly(s)), t;
}
function Zg(n) {
  let e = [];
  const t = at(n, (r) => Dt(r[En]));
  return e = e.concat(ny(t)), e = e.concat(sy(t)), e = e.concat(oy(t)), e = e.concat(ay(t)), e = e.concat(ry(t)), e;
}
function Jg(n) {
  const e = at(n, (i) => !S(i, En)), t = L(e, (i) => ({
    message: "Token Type: ->" + i.name + "<- missing static 'PATTERN' property",
    type: ue.MISSING_PATTERN,
    tokenTypes: [i]
  })), r = Vi(n, e);
  return { errors: t, valid: r };
}
function ey(n) {
  const e = at(n, (i) => {
    const s = i[En];
    return !Dt(s) && !$t(s) && !S(s, "exec") && !Ye(s);
  }), t = L(e, (i) => ({
    message: "Token Type: ->" + i.name + "<- static 'PATTERN' can only be a RegExp, a Function matching the {CustomPatternMatcherFunc} type or an Object matching the {ICustomPattern} interface.",
    type: ue.INVALID_PATTERN,
    tokenTypes: [i]
  })), r = Vi(n, e);
  return { errors: t, valid: r };
}
const ty = /[^\\][$]/;
function ny(n) {
  class e extends uo {
    constructor() {
      super(...arguments), this.found = !1;
    }
    visitEndAnchor(s) {
      this.found = !0;
    }
  }
  const t = at(n, (i) => {
    const s = i.PATTERN;
    try {
      const o = Xi(s), a = new e();
      return a.visit(o), a.found;
    } catch {
      return ty.test(s.source);
    }
  });
  return L(t, (i) => ({
    message: `Unexpected RegExp Anchor Error:
	Token Type: ->` + i.name + `<- static 'PATTERN' cannot contain end of input anchor '$'
	See chevrotain.io/docs/guide/resolving_lexer_errors.html#ANCHORS	for details.`,
    type: ue.EOI_ANCHOR_FOUND,
    tokenTypes: [i]
  }));
}
function ry(n) {
  const e = at(n, (r) => r.PATTERN.test(""));
  return L(e, (r) => ({
    message: "Token Type: ->" + r.name + "<- static 'PATTERN' must not match an empty string",
    type: ue.EMPTY_MATCH_PATTERN,
    tokenTypes: [r]
  }));
}
const iy = /[^\\[][\^]|^\^/;
function sy(n) {
  class e extends uo {
    constructor() {
      super(...arguments), this.found = !1;
    }
    visitStartAnchor(s) {
      this.found = !0;
    }
  }
  const t = at(n, (i) => {
    const s = i.PATTERN;
    try {
      const o = Xi(s), a = new e();
      return a.visit(o), a.found;
    } catch {
      return iy.test(s.source);
    }
  });
  return L(t, (i) => ({
    message: `Unexpected RegExp Anchor Error:
	Token Type: ->` + i.name + `<- static 'PATTERN' cannot contain start of input anchor '^'
	See https://chevrotain.io/docs/guide/resolving_lexer_errors.html#ANCHORS	for details.`,
    type: ue.SOI_ANCHOR_FOUND,
    tokenTypes: [i]
  }));
}
function oy(n) {
  const e = at(n, (r) => {
    const i = r[En];
    return i instanceof RegExp && (i.multiline || i.global);
  });
  return L(e, (r) => ({
    message: "Token Type: ->" + r.name + "<- static 'PATTERN' may NOT contain global('g') or multiline('m')",
    type: ue.UNSUPPORTED_FLAGS_FOUND,
    tokenTypes: [r]
  }));
}
function ay(n) {
  const e = [];
  let t = L(n, (s) => qe(n, (o, a) => (s.PATTERN.source === a.PATTERN.source && !Ge(e, a) && a.PATTERN !== $.NA && (e.push(a), o.push(a)), o), []));
  t = qr(t);
  const r = at(t, (s) => s.length > 1);
  return L(r, (s) => {
    const o = L(s, (u) => u.name);
    return {
      message: `The same RegExp pattern ->${pt(s).PATTERN}<-has been used in all of the following Token Types: ${o.join(", ")} <-`,
      type: ue.DUPLICATE_PATTERNS_FOUND,
      tokenTypes: s
    };
  });
}
function uy(n) {
  const e = at(n, (r) => {
    if (!S(r, "GROUP"))
      return !1;
    const i = r.GROUP;
    return i !== $.SKIPPED && i !== $.NA && !Ye(i);
  });
  return L(e, (r) => ({
    message: "Token Type: ->" + r.name + "<- static 'GROUP' can only be Lexer.SKIPPED/Lexer.NA/A String",
    type: ue.INVALID_GROUP_TYPE_FOUND,
    tokenTypes: [r]
  }));
}
function cy(n, e) {
  const t = at(n, (i) => i.PUSH_MODE !== void 0 && !Ge(e, i.PUSH_MODE));
  return L(t, (i) => ({
    message: `Token Type: ->${i.name}<- static 'PUSH_MODE' value cannot refer to a Lexer Mode ->${i.PUSH_MODE}<-which does not exist`,
    type: ue.PUSH_MODE_DOES_NOT_EXIST,
    tokenTypes: [i]
  }));
}
function ly(n) {
  const e = [], t = qe(n, (r, i, s) => {
    const o = i.PATTERN;
    return o === $.NA || (Ye(o) ? r.push({ str: o, idx: s, tokenType: i }) : Dt(o) && dy(o) && r.push({ str: o.source, idx: s, tokenType: i })), r;
  }, []);
  return F(n, (r, i) => {
    F(t, ({ str: s, idx: o, tokenType: a }) => {
      if (i < o && hy(s, r.PATTERN)) {
        const u = `Token: ->${a.name}<- can never be matched.
Because it appears AFTER the Token Type ->${r.name}<-in the lexer's definition.
See https://chevrotain.io/docs/guide/resolving_lexer_errors.html#UNREACHABLE`;
        e.push({
          message: u,
          type: ue.UNREACHABLE_PATTERN,
          tokenTypes: [r, a]
        });
      }
    });
  }), e;
}
function hy(n, e) {
  if (Dt(e)) {
    const t = e.exec(n);
    return t !== null && t.index === 0;
  } else {
    if ($t(e))
      return e(n, 0, [], {});
    if (S(e, "exec"))
      return e.exec(n, 0, [], {});
    if (typeof e == "string")
      return e === n;
    throw Error("non exhaustive match");
  }
}
function dy(n) {
  return Yn([
    ".",
    "\\",
    "[",
    "]",
    "|",
    "^",
    "$",
    "(",
    ")",
    "?",
    "*",
    "+",
    "{"
  ], (t) => n.source.indexOf(t) !== -1) === void 0;
}
function Fa(n) {
  const e = n.ignoreCase ? "i" : "";
  return new RegExp(`^(?:${n.source})`, e);
}
function Da(n) {
  const e = n.ignoreCase ? "iy" : "y";
  return new RegExp(`${n.source}`, e);
}
function fy(n, e, t) {
  const r = [];
  return S(n, vr) || r.push({
    message: "A MultiMode Lexer cannot be initialized without a <" + vr + `> property in its definition
`,
    type: ue.MULTI_MODE_LEXER_WITHOUT_DEFAULT_MODE
  }), S(n, hi) || r.push({
    message: "A MultiMode Lexer cannot be initialized without a <" + hi + `> property in its definition
`,
    type: ue.MULTI_MODE_LEXER_WITHOUT_MODES_PROPERTY
  }), S(n, hi) && S(n, vr) && !S(n.modes, n.defaultMode) && r.push({
    message: `A MultiMode Lexer cannot be initialized with a ${vr}: <${n.defaultMode}>which does not exist
`,
    type: ue.MULTI_MODE_LEXER_DEFAULT_MODE_VALUE_DOES_NOT_EXIST
  }), S(n, hi) && F(n.modes, (i, s) => {
    F(i, (o, a) => {
      if (Ut(o))
        r.push({
          message: `A Lexer cannot be initialized using an undefined Token Type. Mode:<${s}> at index: <${a}>
`,
          type: ue.LEXER_DEFINITION_CANNOT_CONTAIN_UNDEFINED
        });
      else if (S(o, "LONGER_ALT")) {
        const u = V(o.LONGER_ALT) ? o.LONGER_ALT : [o.LONGER_ALT];
        F(u, (l) => {
          !Ut(l) && !Ge(i, l) && r.push({
            message: `A MultiMode Lexer cannot be initialized with a longer_alt <${l.name}> on token <${o.name}> outside of mode <${s}>
`,
            type: ue.MULTI_MODE_LEXER_LONGER_ALT_NOT_IN_CURRENT_MODE
          });
        });
      }
    });
  }), r;
}
function py(n, e, t) {
  const r = [];
  let i = !1;
  const s = qr(ht(Ie(n.modes))), o = zi(s, (u) => u[En] === $.NA), a = nc(t);
  return e && F(o, (u) => {
    const l = tc(u, a);
    if (l !== !1) {
      const d = {
        message: Ty(u, l),
        type: l.issue,
        tokenType: u
      };
      r.push(d);
    } else
      S(u, "LINE_BREAKS") ? u.LINE_BREAKS === !0 && (i = !0) : co(a, u.PATTERN) && (i = !0);
  }), e && !i && r.push({
    message: `Warning: No LINE_BREAKS Found.
	This Lexer has been defined to track line and column information,
	But none of the Token Types can be identified as matching a line terminator.
	See https://chevrotain.io/docs/guide/resolving_lexer_errors.html#LINE_BREAKS 
	for details.`,
    type: ue.NO_LINE_BREAKS_FLAGS
  }), r;
}
function my(n) {
  const e = {}, t = st(n);
  return F(t, (r) => {
    const i = n[r];
    if (V(i))
      e[r] = [];
    else
      throw Error("non exhaustive match");
  }), e;
}
function ec(n) {
  const e = n.PATTERN;
  if (Dt(e))
    return !1;
  if ($t(e))
    return !0;
  if (S(e, "exec"))
    return !0;
  if (Ye(e))
    return !1;
  throw Error("non exhaustive match");
}
function gy(n) {
  return Ye(n) && n.length === 1 ? n.charCodeAt(0) : !1;
}
const yy = {
  // implements /\n|\r\n?/g.test
  test: function(n) {
    const e = n.length;
    for (let t = this.lastIndex; t < e; t++) {
      const r = n.charCodeAt(t);
      if (r === 10)
        return this.lastIndex = t + 1, !0;
      if (r === 13)
        return n.charCodeAt(t + 1) === 10 ? this.lastIndex = t + 2 : this.lastIndex = t + 1, !0;
    }
    return !1;
  },
  lastIndex: 0
};
function tc(n, e) {
  if (S(n, "LINE_BREAKS"))
    return !1;
  if (Dt(n.PATTERN)) {
    try {
      co(e, n.PATTERN);
    } catch (t) {
      return {
        issue: ue.IDENTIFY_TERMINATOR,
        errMsg: t.message
      };
    }
    return !1;
  } else {
    if (Ye(n.PATTERN))
      return !1;
    if (ec(n))
      return { issue: ue.CUSTOM_LINE_BREAK };
    throw Error("non exhaustive match");
  }
}
function Ty(n, e) {
  if (e.issue === ue.IDENTIFY_TERMINATOR)
    return `Warning: unable to identify line terminator usage in pattern.
	The problem is in the <${n.name}> Token Type
	 Root cause: ${e.errMsg}.
	For details See: https://chevrotain.io/docs/guide/resolving_lexer_errors.html#IDENTIFY_TERMINATOR`;
  if (e.issue === ue.CUSTOM_LINE_BREAK)
    return `Warning: A Custom Token Pattern should specify the <line_breaks> option.
	The problem is in the <${n.name}> Token Type
	For details See: https://chevrotain.io/docs/guide/resolving_lexer_errors.html#CUSTOM_LINE_BREAK`;
  throw Error("non exhaustive match");
}
function nc(n) {
  return L(n, (t) => Ye(t) ? t.charCodeAt(0) : t);
}
function ps(n, e, t) {
  n[e] === void 0 ? n[e] = [t] : n[e].push(t);
}
const Or = 256;
let gi = [];
function Jt(n) {
  return n < Or ? n : gi[n];
}
function Ey() {
  if (te(gi)) {
    gi = new Array(65536);
    for (let n = 0; n < 65536; n++)
      gi[n] = n > 255 ? 255 + ~~(n / 255) : n;
  }
}
function Qr(n, e) {
  const t = n.tokenTypeIdx;
  return t === e.tokenTypeIdx ? !0 : e.isParent === !0 && e.categoryMatchesMap[t] === !0;
}
function Oi(n, e) {
  return n.tokenTypeIdx === e.tokenTypeIdx;
}
let Ua = 1;
const rc = {};
function Zr(n) {
  const e = Cy(n);
  Ay(e), wy(e), by(e), F(e, (t) => {
    t.isParent = t.categoryMatches.length > 0;
  });
}
function Cy(n) {
  let e = Ne(n), t = n, r = !0;
  for (; r; ) {
    t = qr(ht(L(t, (s) => s.CATEGORIES)));
    const i = Vi(t, e);
    e = e.concat(i), te(i) ? r = !1 : t = i;
  }
  return e;
}
function Ay(n) {
  F(n, (e) => {
    sc(e) || (rc[Ua] = e, e.tokenTypeIdx = Ua++), Ba(e) && !V(e.CATEGORIES) && (e.CATEGORIES = [e.CATEGORIES]), Ba(e) || (e.CATEGORIES = []), Iy(e) || (e.categoryMatches = []), vy(e) || (e.categoryMatchesMap = {});
  });
}
function by(n) {
  F(n, (e) => {
    e.categoryMatches = [], F(e.categoryMatchesMap, (t, r) => {
      e.categoryMatches.push(rc[r].tokenTypeIdx);
    });
  });
}
function wy(n) {
  F(n, (e) => {
    ic([], e);
  });
}
function ic(n, e) {
  F(n, (t) => {
    e.categoryMatchesMap[t.tokenTypeIdx] = !0;
  }), F(e.CATEGORIES, (t) => {
    const r = n.concat(e);
    Ge(r, t) || ic(r, t);
  });
}
function sc(n) {
  return S(n, "tokenTypeIdx");
}
function Ba(n) {
  return S(n, "CATEGORIES");
}
function Iy(n) {
  return S(n, "categoryMatches");
}
function vy(n) {
  return S(n, "categoryMatchesMap");
}
function Oy(n) {
  return S(n, "tokenTypeIdx");
}
const _y = {
  buildUnableToPopLexerModeMessage(n) {
    return `Unable to pop Lexer Mode after encountering Token ->${n.image}<- The Mode Stack is empty`;
  },
  buildUnexpectedCharactersMessage(n, e, t, r, i) {
    return `unexpected character: ->${n.charAt(e)}<- at offset: ${e}, skipped ${t} characters.`;
  }
};
var ue;
(function(n) {
  n[n.MISSING_PATTERN = 0] = "MISSING_PATTERN", n[n.INVALID_PATTERN = 1] = "INVALID_PATTERN", n[n.EOI_ANCHOR_FOUND = 2] = "EOI_ANCHOR_FOUND", n[n.UNSUPPORTED_FLAGS_FOUND = 3] = "UNSUPPORTED_FLAGS_FOUND", n[n.DUPLICATE_PATTERNS_FOUND = 4] = "DUPLICATE_PATTERNS_FOUND", n[n.INVALID_GROUP_TYPE_FOUND = 5] = "INVALID_GROUP_TYPE_FOUND", n[n.PUSH_MODE_DOES_NOT_EXIST = 6] = "PUSH_MODE_DOES_NOT_EXIST", n[n.MULTI_MODE_LEXER_WITHOUT_DEFAULT_MODE = 7] = "MULTI_MODE_LEXER_WITHOUT_DEFAULT_MODE", n[n.MULTI_MODE_LEXER_WITHOUT_MODES_PROPERTY = 8] = "MULTI_MODE_LEXER_WITHOUT_MODES_PROPERTY", n[n.MULTI_MODE_LEXER_DEFAULT_MODE_VALUE_DOES_NOT_EXIST = 9] = "MULTI_MODE_LEXER_DEFAULT_MODE_VALUE_DOES_NOT_EXIST", n[n.LEXER_DEFINITION_CANNOT_CONTAIN_UNDEFINED = 10] = "LEXER_DEFINITION_CANNOT_CONTAIN_UNDEFINED", n[n.SOI_ANCHOR_FOUND = 11] = "SOI_ANCHOR_FOUND", n[n.EMPTY_MATCH_PATTERN = 12] = "EMPTY_MATCH_PATTERN", n[n.NO_LINE_BREAKS_FLAGS = 13] = "NO_LINE_BREAKS_FLAGS", n[n.UNREACHABLE_PATTERN = 14] = "UNREACHABLE_PATTERN", n[n.IDENTIFY_TERMINATOR = 15] = "IDENTIFY_TERMINATOR", n[n.CUSTOM_LINE_BREAK = 16] = "CUSTOM_LINE_BREAK", n[n.MULTI_MODE_LEXER_LONGER_ALT_NOT_IN_CURRENT_MODE = 17] = "MULTI_MODE_LEXER_LONGER_ALT_NOT_IN_CURRENT_MODE";
})(ue || (ue = {}));
const _r = {
  deferDefinitionErrorsHandling: !1,
  positionTracking: "full",
  lineTerminatorsPattern: /\n|\r\n?/g,
  lineTerminatorCharacters: [`
`, "\r"],
  ensureOptimizations: !1,
  safeMode: !1,
  errorMessageProvider: _y,
  traceInitPerf: !1,
  skipValidations: !1,
  recoveryEnabled: !0
};
Object.freeze(_r);
class $ {
  constructor(e, t = _r) {
    if (this.lexerDefinition = e, this.lexerDefinitionErrors = [], this.lexerDefinitionWarning = [], this.patternIdxToConfig = {}, this.charCodeToPatternIdxToConfig = {}, this.modes = [], this.emptyGroups = {}, this.trackStartLines = !0, this.trackEndLines = !0, this.hasCustom = !1, this.canModeBeOptimized = {}, this.TRACE_INIT = (i, s) => {
      if (this.traceInitPerf === !0) {
        this.traceInitIndent++;
        const o = new Array(this.traceInitIndent + 1).join("	");
        this.traceInitIndent < this.traceInitMaxIdent && console.log(`${o}--> <${i}>`);
        const { time: a, value: u } = qu(s), l = a > 10 ? console.warn : console.log;
        return this.traceInitIndent < this.traceInitMaxIdent && l(`${o}<-- <${i}> time: ${a}ms`), this.traceInitIndent--, u;
      } else
        return s();
    }, typeof t == "boolean")
      throw Error(`The second argument to the Lexer constructor is now an ILexerConfig Object.
a boolean 2nd argument is no longer supported`);
    this.config = ze({}, _r, t);
    const r = this.config.traceInitPerf;
    r === !0 ? (this.traceInitMaxIdent = 1 / 0, this.traceInitPerf = !0) : typeof r == "number" && (this.traceInitMaxIdent = r, this.traceInitPerf = !0), this.traceInitIndent = -1, this.TRACE_INIT("Lexer Constructor", () => {
      let i, s = !0;
      this.TRACE_INIT("Lexer Config handling", () => {
        if (this.config.lineTerminatorsPattern === _r.lineTerminatorsPattern)
          this.config.lineTerminatorsPattern = yy;
        else if (this.config.lineTerminatorCharacters === _r.lineTerminatorCharacters)
          throw Error(`Error: Missing <lineTerminatorCharacters> property on the Lexer config.
	For details See: https://chevrotain.io/docs/guide/resolving_lexer_errors.html#MISSING_LINE_TERM_CHARS`);
        if (t.safeMode && t.ensureOptimizations)
          throw Error('"safeMode" and "ensureOptimizations" flags are mutually exclusive.');
        this.trackStartLines = /full|onlyStart/i.test(this.config.positionTracking), this.trackEndLines = /full/i.test(this.config.positionTracking), V(e) ? i = {
          modes: { defaultMode: Ne(e) },
          defaultMode: vr
        } : (s = !1, i = Ne(e));
      }), this.config.skipValidations === !1 && (this.TRACE_INIT("performRuntimeChecks", () => {
        this.lexerDefinitionErrors = this.lexerDefinitionErrors.concat(fy(i, this.trackStartLines, this.config.lineTerminatorCharacters));
      }), this.TRACE_INIT("performWarningRuntimeChecks", () => {
        this.lexerDefinitionWarning = this.lexerDefinitionWarning.concat(py(i, this.trackStartLines, this.config.lineTerminatorCharacters));
      })), i.modes = i.modes ? i.modes : {}, F(i.modes, (a, u) => {
        i.modes[u] = zi(a, (l) => Ut(l));
      });
      const o = st(i.modes);
      if (F(i.modes, (a, u) => {
        this.TRACE_INIT(`Mode: <${u}> processing`, () => {
          if (this.modes.push(u), this.config.skipValidations === !1 && this.TRACE_INIT("validatePatterns", () => {
            this.lexerDefinitionErrors = this.lexerDefinitionErrors.concat(Qg(a, o));
          }), te(this.lexerDefinitionErrors)) {
            Zr(a);
            let l;
            this.TRACE_INIT("analyzeTokenTypes", () => {
              l = Xg(a, {
                lineTerminatorCharacters: this.config.lineTerminatorCharacters,
                positionTracking: t.positionTracking,
                ensureOptimizations: t.ensureOptimizations,
                safeMode: t.safeMode,
                tracer: this.TRACE_INIT
              });
            }), this.patternIdxToConfig[u] = l.patternIdxToConfig, this.charCodeToPatternIdxToConfig[u] = l.charCodeToPatternIdxToConfig, this.emptyGroups = ze({}, this.emptyGroups, l.emptyGroups), this.hasCustom = l.hasCustom || this.hasCustom, this.canModeBeOptimized[u] = l.canBeOptimized;
          }
        });
      }), this.defaultMode = i.defaultMode, !te(this.lexerDefinitionErrors) && !this.config.deferDefinitionErrorsHandling) {
        const u = L(this.lexerDefinitionErrors, (l) => l.message).join(`-----------------------
`);
        throw new Error(`Errors detected in definition of Lexer:
` + u);
      }
      F(this.lexerDefinitionWarning, (a) => {
        zu(a.message);
      }), this.TRACE_INIT("Choosing sub-methods implementations", () => {
        if (Ju ? (this.chopInput = Hn, this.match = this.matchWithTest) : (this.updateLastIndex = be, this.match = this.matchWithExec), s && (this.handleModes = be), this.trackStartLines === !1 && (this.computeNewColumn = Hn), this.trackEndLines === !1 && (this.updateTokenEndLineColumnLocation = be), /full/i.test(this.config.positionTracking))
          this.createTokenInstance = this.createFullToken;
        else if (/onlyStart/i.test(this.config.positionTracking))
          this.createTokenInstance = this.createStartOnlyToken;
        else if (/onlyOffset/i.test(this.config.positionTracking))
          this.createTokenInstance = this.createOffsetOnlyToken;
        else
          throw Error(`Invalid <positionTracking> config option: "${this.config.positionTracking}"`);
        this.hasCustom ? (this.addToken = this.addTokenUsingPush, this.handlePayload = this.handlePayloadWithCustom) : (this.addToken = this.addTokenUsingMemberAccess, this.handlePayload = this.handlePayloadNoCustom);
      }), this.TRACE_INIT("Failed Optimization Warnings", () => {
        const a = qe(this.canModeBeOptimized, (u, l, h) => (l === !1 && u.push(h), u), []);
        if (t.ensureOptimizations && !te(a))
          throw Error(`Lexer Modes: < ${a.join(", ")} > cannot be optimized.
	 Disable the "ensureOptimizations" lexer config flag to silently ignore this and run the lexer in an un-optimized mode.
	 Or inspect the console log for details on how to resolve these issues.`);
      }), this.TRACE_INIT("clearRegExpParserCache", () => {
        Kg();
      }), this.TRACE_INIT("toFastProperties", () => {
        Xu(this);
      });
    });
  }
  tokenize(e, t = this.defaultMode) {
    if (!te(this.lexerDefinitionErrors)) {
      const i = L(this.lexerDefinitionErrors, (s) => s.message).join(`-----------------------
`);
      throw new Error(`Unable to Tokenize because Errors detected in definition of Lexer:
` + i);
    }
    return this.tokenizeInternal(e, t);
  }
  // There is quite a bit of duplication between this and "tokenizeInternalLazy"
  // This is intentional due to performance considerations.
  // this method also used quite a bit of `!` none null assertions because it is too optimized
  // for `tsc` to always understand it is "safe"
  tokenizeInternal(e, t) {
    let r, i, s, o, a, u, l, h, d, f, A, w, N, y, T;
    const C = e, E = C.length;
    let I = 0, P = 0;
    const Y = this.hasCustom ? 0 : Math.floor(e.length / 10), Ee = new Array(Y), J = [];
    let Lt = this.trackStartLines ? 1 : void 0, Ve = this.trackStartLines ? 1 : void 0;
    const Ct = my(this.emptyGroups), Rn = this.trackStartLines, Wt = this.config.lineTerminatorsPattern;
    let St = 0, Pe = [], z = [];
    const Le = [], mr = [];
    Object.freeze(mr);
    let Yt;
    function gr() {
      return Pe;
    }
    function yr(j) {
      const He = Jt(j), Kt = z[He];
      return Kt === void 0 ? mr : Kt;
    }
    const ii = (j) => {
      if (Le.length === 1 && // if we have both a POP_MODE and a PUSH_MODE this is in-fact a "transition"
      // So no error should occur.
      j.tokenType.PUSH_MODE === void 0) {
        const He = this.config.errorMessageProvider.buildUnableToPopLexerModeMessage(j);
        J.push({
          offset: j.startOffset,
          line: j.startLine,
          column: j.startColumn,
          length: j.image.length,
          message: He
        });
      } else {
        Le.pop();
        const He = Wn(Le);
        Pe = this.patternIdxToConfig[He], z = this.charCodeToPatternIdxToConfig[He], St = Pe.length;
        const Kt = this.canModeBeOptimized[He] && this.config.safeMode === !1;
        z && Kt ? Yt = yr : Yt = gr;
      }
    };
    function M(j) {
      Le.push(j), z = this.charCodeToPatternIdxToConfig[j], Pe = this.patternIdxToConfig[j], St = Pe.length, St = Pe.length;
      const He = this.canModeBeOptimized[j] && this.config.safeMode === !1;
      z && He ? Yt = yr : Yt = gr;
    }
    M.call(this, t);
    let Oe;
    const si = this.config.recoveryEnabled;
    for (; I < E; ) {
      u = null;
      const j = C.charCodeAt(I), He = Yt(j), Kt = He.length;
      for (r = 0; r < Kt; r++) {
        Oe = He[r];
        const Se = Oe.pattern;
        l = null;
        const ut = Oe.short;
        if (ut !== !1 ? j === ut && (u = Se) : Oe.isCustom === !0 ? (T = Se.exec(C, I, Ee, Ct), T !== null ? (u = T[0], T.payload !== void 0 && (l = T.payload)) : u = null) : (this.updateLastIndex(Se, I), u = this.match(Se, e, I)), u !== null) {
          if (a = Oe.longerAlt, a !== void 0) {
            const Ce = a.length;
            for (s = 0; s < Ce; s++) {
              const Ze = Pe[a[s]], Je = Ze.pattern;
              if (h = null, Ze.isCustom === !0 ? (T = Je.exec(C, I, Ee, Ct), T !== null ? (o = T[0], T.payload !== void 0 && (h = T.payload)) : o = null) : (this.updateLastIndex(Je, I), o = this.match(Je, e, I)), o && o.length > u.length) {
                u = o, l = h, Oe = Ze;
                break;
              }
            }
          }
          break;
        }
      }
      if (u !== null) {
        if (d = u.length, f = Oe.group, f !== void 0 && (A = Oe.tokenTypeIdx, w = this.createTokenInstance(u, I, A, Oe.tokenType, Lt, Ve, d), this.handlePayload(w, l), f === !1 ? P = this.addToken(Ee, P, w) : Ct[f].push(w)), e = this.chopInput(e, d), I = I + d, Ve = this.computeNewColumn(Ve, d), Rn === !0 && Oe.canLineTerminator === !0) {
          let Se = 0, ut, Ce;
          Wt.lastIndex = 0;
          do
            ut = Wt.test(u), ut === !0 && (Ce = Wt.lastIndex - 1, Se++);
          while (ut === !0);
          Se !== 0 && (Lt = Lt + Se, Ve = d - Ce, this.updateTokenEndLineColumnLocation(w, f, Ce, Se, Lt, Ve, d));
        }
        this.handleModes(Oe, ii, M, w);
      } else {
        const Se = I, ut = Lt, Ce = Ve;
        let Ze = si === !1;
        for (; Ze === !1 && I < E; )
          for (e = this.chopInput(e, 1), I++, i = 0; i < St; i++) {
            const Je = Pe[i], Nn = Je.pattern, oi = Je.short;
            if (oi !== !1 ? C.charCodeAt(I) === oi && (Ze = !0) : Je.isCustom === !0 ? Ze = Nn.exec(C, I, Ee, Ct) !== null : (this.updateLastIndex(Nn, I), Ze = Nn.exec(e) !== null), Ze === !0)
              break;
          }
        if (N = I - Se, Ve = this.computeNewColumn(Ve, N), y = this.config.errorMessageProvider.buildUnexpectedCharactersMessage(C, Se, N, ut, Ce), J.push({
          offset: Se,
          line: ut,
          column: Ce,
          length: N,
          message: y
        }), si === !1)
          break;
      }
    }
    return this.hasCustom || (Ee.length = P), {
      tokens: Ee,
      groups: Ct,
      errors: J
    };
  }
  handleModes(e, t, r, i) {
    if (e.pop === !0) {
      const s = e.push;
      t(i), s !== void 0 && r.call(this, s);
    } else e.push !== void 0 && r.call(this, e.push);
  }
  chopInput(e, t) {
    return e.substring(t);
  }
  updateLastIndex(e, t) {
    e.lastIndex = t;
  }
  // TODO: decrease this under 600 characters? inspect stripping comments option in TSC compiler
  updateTokenEndLineColumnLocation(e, t, r, i, s, o, a) {
    let u, l;
    t !== void 0 && (u = r === a - 1, l = u ? -1 : 0, i === 1 && u === !0 || (e.endLine = s + l, e.endColumn = o - 1 + -l));
  }
  computeNewColumn(e, t) {
    return e + t;
  }
  createOffsetOnlyToken(e, t, r, i) {
    return {
      image: e,
      startOffset: t,
      tokenTypeIdx: r,
      tokenType: i
    };
  }
  createStartOnlyToken(e, t, r, i, s, o) {
    return {
      image: e,
      startOffset: t,
      startLine: s,
      startColumn: o,
      tokenTypeIdx: r,
      tokenType: i
    };
  }
  createFullToken(e, t, r, i, s, o, a) {
    return {
      image: e,
      startOffset: t,
      endOffset: t + a - 1,
      startLine: s,
      endLine: s,
      startColumn: o,
      endColumn: o + a - 1,
      tokenTypeIdx: r,
      tokenType: i
    };
  }
  addTokenUsingPush(e, t, r) {
    return e.push(r), t;
  }
  addTokenUsingMemberAccess(e, t, r) {
    return e[t] = r, t++, t;
  }
  handlePayloadNoCustom(e, t) {
  }
  handlePayloadWithCustom(e, t) {
    t !== null && (e.payload = t);
  }
  matchWithTest(e, t, r) {
    return e.test(t) === !0 ? t.substring(r, e.lastIndex) : null;
  }
  matchWithExec(e, t) {
    const r = e.exec(t);
    return r !== null ? r[0] : null;
  }
}
$.SKIPPED = "This marks a skipped Token pattern, this means each token identified by it willbe consumed and then thrown into oblivion, this can be used to for example to completely ignore whitespace.";
$.NA = /NOT_APPLICABLE/;
function Rr(n) {
  return oc(n) ? n.LABEL : n.name;
}
function oc(n) {
  return Ye(n.LABEL) && n.LABEL !== "";
}
const xy = "parent", $a = "categories", Ga = "label", Ha = "group", ja = "push_mode", Wa = "pop_mode", Ya = "longer_alt", Ka = "line_breaks", Va = "start_chars_hint";
function U(n) {
  return Ry(n);
}
function Ry(n) {
  const e = n.pattern, t = {};
  if (t.name = n.name, Ut(e) || (t.PATTERN = e), S(n, xy))
    throw `The parent property is no longer supported.
See: https://github.com/chevrotain/chevrotain/issues/564#issuecomment-349062346 for details.`;
  return S(n, $a) && (t.CATEGORIES = n[$a]), Zr([t]), S(n, Ga) && (t.LABEL = n[Ga]), S(n, Ha) && (t.GROUP = n[Ha]), S(n, Wa) && (t.POP_MODE = n[Wa]), S(n, ja) && (t.PUSH_MODE = n[ja]), S(n, Ya) && (t.LONGER_ALT = n[Ya]), S(n, Ka) && (t.LINE_BREAKS = n[Ka]), S(n, Va) && (t.START_CHARS_HINT = n[Va]), t;
}
const vt = U({ name: "EOF", pattern: $.NA });
Zr([vt]);
function Qi(n, e, t, r, i, s, o, a) {
  return {
    image: e,
    startOffset: t,
    endOffset: r,
    startLine: i,
    endLine: s,
    startColumn: o,
    endColumn: a,
    tokenTypeIdx: n.tokenTypeIdx,
    tokenType: n
  };
}
function Ny(n, e) {
  return Qr(n, e);
}
const ac = {
  buildMismatchTokenMessage({ expected: n, actual: e, previous: t, ruleName: r }) {
    return `Expecting ${oc(n) ? `--> ${Rr(n)} <--` : `token of type --> ${n.name} <--`} but found --> '${e.image}' <--`;
  },
  buildNotAllInputParsedMessage({ firstRedundant: n, ruleName: e }) {
    return "Redundant input, expecting EOF but found: " + n.image;
  },
  buildNoViableAltMessage({ expectedPathsPerAlt: n, actual: e, previous: t, customUserDescription: r, ruleName: i }) {
    const s = "Expecting: ", a = `
but found: '` + pt(e).image + "'";
    if (r)
      return s + r + a;
    {
      const u = qe(n, (f, A) => f.concat(A), []), l = L(u, (f) => `[${L(f, (A) => Rr(A)).join(", ")}]`), d = `one of these possible Token sequences:
${L(l, (f, A) => `  ${A + 1}. ${f}`).join(`
`)}`;
      return s + d + a;
    }
  },
  buildEarlyExitMessage({ expectedIterationPaths: n, actual: e, customUserDescription: t, ruleName: r }) {
    const i = "Expecting: ", o = `
but found: '` + pt(e).image + "'";
    if (t)
      return i + t + o;
    {
      const u = `expecting at least one iteration which starts with one of these possible Token sequences::
  <${L(n, (l) => `[${L(l, (h) => Rr(h)).join(",")}]`).join(" ,")}>`;
      return i + u + o;
    }
  }
};
Object.freeze(ac);
const Py = {
  buildRuleNotFoundError(n, e) {
    return "Invalid grammar, reference to a rule which is not defined: ->" + e.nonTerminalName + `<-
inside top level rule: ->` + n.name + "<-";
  }
}, dn = {
  buildDuplicateFoundError(n, e) {
    function t(h) {
      return h instanceof oe ? h.terminalType.name : h instanceof Xe ? h.nonTerminalName : "";
    }
    const r = n.name, i = pt(e), s = i.idx, o = At(i), a = t(i), u = s > 0;
    let l = `->${o}${u ? s : ""}<- ${a ? `with argument: ->${a}<-` : ""}
                  appears more than once (${e.length} times) in the top level rule: ->${r}<-.                  
                  For further details see: https://chevrotain.io/docs/FAQ.html#NUMERICAL_SUFFIXES 
                  `;
    return l = l.replace(/[ \t]+/g, " "), l = l.replace(/\s\s+/g, `
`), l;
  },
  buildNamespaceConflictError(n) {
    return `Namespace conflict found in grammar.
The grammar has both a Terminal(Token) and a Non-Terminal(Rule) named: <${n.name}>.
To resolve this make sure each Terminal and Non-Terminal names are unique
This is easy to accomplish by using the convention that Terminal names start with an uppercase letter
and Non-Terminal names start with a lower case letter.`;
  },
  buildAlternationPrefixAmbiguityError(n) {
    const e = L(n.prefixPath, (i) => Rr(i)).join(", "), t = n.alternation.idx === 0 ? "" : n.alternation.idx;
    return `Ambiguous alternatives: <${n.ambiguityIndices.join(" ,")}> due to common lookahead prefix
in <OR${t}> inside <${n.topLevelRule.name}> Rule,
<${e}> may appears as a prefix path in all these alternatives.
See: https://chevrotain.io/docs/guide/resolving_grammar_errors.html#COMMON_PREFIX
For Further details.`;
  },
  buildAlternationAmbiguityError(n) {
    const e = L(n.prefixPath, (i) => Rr(i)).join(", "), t = n.alternation.idx === 0 ? "" : n.alternation.idx;
    let r = `Ambiguous Alternatives Detected: <${n.ambiguityIndices.join(" ,")}> in <OR${t}> inside <${n.topLevelRule.name}> Rule,
<${e}> may appears as a prefix path in all these alternatives.
`;
    return r = r + `See: https://chevrotain.io/docs/guide/resolving_grammar_errors.html#AMBIGUOUS_ALTERNATIVES
For Further details.`, r;
  },
  buildEmptyRepetitionError(n) {
    let e = At(n.repetition);
    return n.repetition.idx !== 0 && (e += n.repetition.idx), `The repetition <${e}> within Rule <${n.topLevelRule.name}> can never consume any tokens.
This could lead to an infinite loop.`;
  },
  // TODO: remove - `errors_public` from nyc.config.js exclude
  //       once this method is fully removed from this file
  buildTokenNameError(n) {
    return "deprecated";
  },
  buildEmptyAlternationError(n) {
    return `Ambiguous empty alternative: <${n.emptyChoiceIdx + 1}> in <OR${n.alternation.idx}> inside <${n.topLevelRule.name}> Rule.
Only the last alternative may be an empty alternative.`;
  },
  buildTooManyAlternativesError(n) {
    return `An Alternation cannot have more than 256 alternatives:
<OR${n.alternation.idx}> inside <${n.topLevelRule.name}> Rule.
 has ${n.alternation.definition.length + 1} alternatives.`;
  },
  buildLeftRecursionError(n) {
    const e = n.topLevelRule.name, t = L(n.leftRecursionPath, (s) => s.name), r = `${e} --> ${t.concat([e]).join(" --> ")}`;
    return `Left Recursion found in grammar.
rule: <${e}> can be invoked from itself (directly or indirectly)
without consuming any Tokens. The grammar path that causes this is: 
 ${r}
 To fix this refactor your grammar to remove the left recursion.
see: https://en.wikipedia.org/wiki/LL_parser#Left_factoring.`;
  },
  // TODO: remove - `errors_public` from nyc.config.js exclude
  //       once this method is fully removed from this file
  buildInvalidRuleNameError(n) {
    return "deprecated";
  },
  buildDuplicateRuleNameError(n) {
    let e;
    return n.topLevelRule instanceof or ? e = n.topLevelRule.name : e = n.topLevelRule, `Duplicate definition, rule: ->${e}<- is already defined in the grammar: ->${n.grammarName}<-`;
  }
};
function Ly(n, e) {
  const t = new Sy(n, e);
  return t.resolveRefs(), t.errors;
}
class Sy extends ar {
  constructor(e, t) {
    super(), this.nameToTopRule = e, this.errMsgProvider = t, this.errors = [];
  }
  resolveRefs() {
    F(Ie(this.nameToTopRule), (e) => {
      this.currTopLevel = e, e.accept(this);
    });
  }
  visitNonTerminal(e) {
    const t = this.nameToTopRule[e.nonTerminalName];
    if (t)
      e.referencedRule = t;
    else {
      const r = this.errMsgProvider.buildRuleNotFoundError(this.currTopLevel, e);
      this.errors.push({
        message: r,
        type: Be.UNRESOLVED_SUBRULE_REF,
        ruleName: this.currTopLevel.name,
        unresolvedRefName: e.nonTerminalName
      });
    }
  }
}
class My extends qi {
  constructor(e, t) {
    super(), this.topProd = e, this.path = t, this.possibleTokTypes = [], this.nextProductionName = "", this.nextProductionOccurrence = 0, this.found = !1, this.isAtEndOfPath = !1;
  }
  startWalking() {
    if (this.found = !1, this.path.ruleStack[0] !== this.topProd.name)
      throw Error("The path does not start with the walker's top Rule!");
    return this.ruleStack = Ne(this.path.ruleStack).reverse(), this.occurrenceStack = Ne(this.path.occurrenceStack).reverse(), this.ruleStack.pop(), this.occurrenceStack.pop(), this.updateExpectedNext(), this.walk(this.topProd), this.possibleTokTypes;
  }
  walk(e, t = []) {
    this.found || super.walk(e, t);
  }
  walkProdRef(e, t, r) {
    if (e.referencedRule.name === this.nextProductionName && e.idx === this.nextProductionOccurrence) {
      const i = t.concat(r);
      this.updateExpectedNext(), this.walk(e.referencedRule, i);
    }
  }
  updateExpectedNext() {
    te(this.ruleStack) ? (this.nextProductionName = "", this.nextProductionOccurrence = 0, this.isAtEndOfPath = !0) : (this.nextProductionName = this.ruleStack.pop(), this.nextProductionOccurrence = this.occurrenceStack.pop());
  }
}
class ky extends My {
  constructor(e, t) {
    super(e, t), this.path = t, this.nextTerminalName = "", this.nextTerminalOccurrence = 0, this.nextTerminalName = this.path.lastTok.name, this.nextTerminalOccurrence = this.path.lastTokOccurrence;
  }
  walkTerminal(e, t, r) {
    if (this.isAtEndOfPath && e.terminalType.name === this.nextTerminalName && e.idx === this.nextTerminalOccurrence && !this.found) {
      const i = t.concat(r), s = new Ke({ definition: i });
      this.possibleTokTypes = Xr(s), this.found = !0;
    }
  }
}
class Zi extends qi {
  constructor(e, t) {
    super(), this.topRule = e, this.occurrence = t, this.result = {
      token: void 0,
      occurrence: void 0,
      isEndOfRule: void 0
    };
  }
  startWalking() {
    return this.walk(this.topRule), this.result;
  }
}
class Fy extends Zi {
  walkMany(e, t, r) {
    if (e.idx === this.occurrence) {
      const i = pt(t.concat(r));
      this.result.isEndOfRule = i === void 0, i instanceof oe && (this.result.token = i.terminalType, this.result.occurrence = i.idx);
    } else
      super.walkMany(e, t, r);
  }
}
class za extends Zi {
  walkManySep(e, t, r) {
    if (e.idx === this.occurrence) {
      const i = pt(t.concat(r));
      this.result.isEndOfRule = i === void 0, i instanceof oe && (this.result.token = i.terminalType, this.result.occurrence = i.idx);
    } else
      super.walkManySep(e, t, r);
  }
}
class Dy extends Zi {
  walkAtLeastOne(e, t, r) {
    if (e.idx === this.occurrence) {
      const i = pt(t.concat(r));
      this.result.isEndOfRule = i === void 0, i instanceof oe && (this.result.token = i.terminalType, this.result.occurrence = i.idx);
    } else
      super.walkAtLeastOne(e, t, r);
  }
}
class qa extends Zi {
  walkAtLeastOneSep(e, t, r) {
    if (e.idx === this.occurrence) {
      const i = pt(t.concat(r));
      this.result.isEndOfRule = i === void 0, i instanceof oe && (this.result.token = i.terminalType, this.result.occurrence = i.idx);
    } else
      super.walkAtLeastOneSep(e, t, r);
  }
}
function Rs(n, e, t = []) {
  t = Ne(t);
  let r = [], i = 0;
  function s(a) {
    return a.concat(Re(n, i + 1));
  }
  function o(a) {
    const u = Rs(s(a), e, t);
    return r.concat(u);
  }
  for (; t.length < e && i < n.length; ) {
    const a = n[i];
    if (a instanceof Ke)
      return o(a.definition);
    if (a instanceof Xe)
      return o(a.definition);
    if (a instanceof We)
      r = o(a.definition);
    else if (a instanceof Nt) {
      const u = a.definition.concat([
        new ve({
          definition: a.definition
        })
      ]);
      return o(u);
    } else if (a instanceof Pt) {
      const u = [
        new Ke({ definition: a.definition }),
        new ve({
          definition: [new oe({ terminalType: a.separator })].concat(a.definition)
        })
      ];
      return o(u);
    } else if (a instanceof Tt) {
      const u = a.definition.concat([
        new ve({
          definition: [new oe({ terminalType: a.separator })].concat(a.definition)
        })
      ]);
      r = o(u);
    } else if (a instanceof ve) {
      const u = a.definition.concat([
        new ve({
          definition: a.definition
        })
      ]);
      r = o(u);
    } else {
      if (a instanceof Et)
        return F(a.definition, (u) => {
          te(u.definition) === !1 && (r = o(u.definition));
        }), r;
      if (a instanceof oe)
        t.push(a.terminalType);
      else
        throw Error("non exhaustive match");
    }
    i++;
  }
  return r.push({
    partialPath: t,
    suffixDef: Re(n, i)
  }), r;
}
function uc(n, e, t, r) {
  const i = "EXIT_NONE_TERMINAL", s = [i], o = "EXIT_ALTERNATIVE";
  let a = !1;
  const u = e.length, l = u - r - 1, h = [], d = [];
  for (d.push({
    idx: -1,
    def: n,
    ruleStack: [],
    occurrenceStack: []
  }); !te(d); ) {
    const f = d.pop();
    if (f === o) {
      a && Wn(d).idx <= l && d.pop();
      continue;
    }
    const A = f.def, w = f.idx, N = f.ruleStack, y = f.occurrenceStack;
    if (te(A))
      continue;
    const T = A[0];
    if (T === i) {
      const C = {
        idx: w,
        def: Re(A),
        ruleStack: Fr(N),
        occurrenceStack: Fr(y)
      };
      d.push(C);
    } else if (T instanceof oe)
      if (w < u - 1) {
        const C = w + 1, E = e[C];
        if (t(E, T.terminalType)) {
          const I = {
            idx: C,
            def: Re(A),
            ruleStack: N,
            occurrenceStack: y
          };
          d.push(I);
        }
      } else if (w === u - 1)
        h.push({
          nextTokenType: T.terminalType,
          nextTokenOccurrence: T.idx,
          ruleStack: N,
          occurrenceStack: y
        }), a = !0;
      else
        throw Error("non exhaustive match");
    else if (T instanceof Xe) {
      const C = Ne(N);
      C.push(T.nonTerminalName);
      const E = Ne(y);
      E.push(T.idx);
      const I = {
        idx: w,
        def: T.definition.concat(s, Re(A)),
        ruleStack: C,
        occurrenceStack: E
      };
      d.push(I);
    } else if (T instanceof We) {
      const C = {
        idx: w,
        def: Re(A),
        ruleStack: N,
        occurrenceStack: y
      };
      d.push(C), d.push(o);
      const E = {
        idx: w,
        def: T.definition.concat(Re(A)),
        ruleStack: N,
        occurrenceStack: y
      };
      d.push(E);
    } else if (T instanceof Nt) {
      const C = new ve({
        definition: T.definition,
        idx: T.idx
      }), E = T.definition.concat([C], Re(A)), I = {
        idx: w,
        def: E,
        ruleStack: N,
        occurrenceStack: y
      };
      d.push(I);
    } else if (T instanceof Pt) {
      const C = new oe({
        terminalType: T.separator
      }), E = new ve({
        definition: [C].concat(T.definition),
        idx: T.idx
      }), I = T.definition.concat([E], Re(A)), P = {
        idx: w,
        def: I,
        ruleStack: N,
        occurrenceStack: y
      };
      d.push(P);
    } else if (T instanceof Tt) {
      const C = {
        idx: w,
        def: Re(A),
        ruleStack: N,
        occurrenceStack: y
      };
      d.push(C), d.push(o);
      const E = new oe({
        terminalType: T.separator
      }), I = new ve({
        definition: [E].concat(T.definition),
        idx: T.idx
      }), P = T.definition.concat([I], Re(A)), Y = {
        idx: w,
        def: P,
        ruleStack: N,
        occurrenceStack: y
      };
      d.push(Y);
    } else if (T instanceof ve) {
      const C = {
        idx: w,
        def: Re(A),
        ruleStack: N,
        occurrenceStack: y
      };
      d.push(C), d.push(o);
      const E = new ve({
        definition: T.definition,
        idx: T.idx
      }), I = T.definition.concat([E], Re(A)), P = {
        idx: w,
        def: I,
        ruleStack: N,
        occurrenceStack: y
      };
      d.push(P);
    } else if (T instanceof Et)
      for (let C = T.definition.length - 1; C >= 0; C--) {
        const E = T.definition[C], I = {
          idx: w,
          def: E.definition.concat(Re(A)),
          ruleStack: N,
          occurrenceStack: y
        };
        d.push(I), d.push(o);
      }
    else if (T instanceof Ke)
      d.push({
        idx: w,
        def: T.definition.concat(Re(A)),
        ruleStack: N,
        occurrenceStack: y
      });
    else if (T instanceof or)
      d.push(Uy(T, w, N, y));
    else
      throw Error("non exhaustive match");
  }
  return h;
}
function Uy(n, e, t, r) {
  const i = Ne(t);
  i.push(n.name);
  const s = Ne(r);
  return s.push(1), {
    idx: e,
    def: n.definition,
    ruleStack: i,
    occurrenceStack: s
  };
}
var ae;
(function(n) {
  n[n.OPTION = 0] = "OPTION", n[n.REPETITION = 1] = "REPETITION", n[n.REPETITION_MANDATORY = 2] = "REPETITION_MANDATORY", n[n.REPETITION_MANDATORY_WITH_SEPARATOR = 3] = "REPETITION_MANDATORY_WITH_SEPARATOR", n[n.REPETITION_WITH_SEPARATOR = 4] = "REPETITION_WITH_SEPARATOR", n[n.ALTERNATION = 5] = "ALTERNATION";
})(ae || (ae = {}));
function cc(n) {
  if (n instanceof We || n === "Option")
    return ae.OPTION;
  if (n instanceof ve || n === "Repetition")
    return ae.REPETITION;
  if (n instanceof Nt || n === "RepetitionMandatory")
    return ae.REPETITION_MANDATORY;
  if (n instanceof Pt || n === "RepetitionMandatoryWithSeparator")
    return ae.REPETITION_MANDATORY_WITH_SEPARATOR;
  if (n instanceof Tt || n === "RepetitionWithSeparator")
    return ae.REPETITION_WITH_SEPARATOR;
  if (n instanceof Et || n === "Alternation")
    return ae.ALTERNATION;
  throw Error("non exhaustive match");
}
function By(n, e, t, r, i, s) {
  const o = lo(n, e, t), a = dc(o) ? Oi : Qr;
  return s(o, r, a, i);
}
function $y(n, e, t, r, i, s) {
  const o = ho(n, e, i, t), a = dc(o) ? Oi : Qr;
  return s(o[0], a, r);
}
function Gy(n, e, t, r) {
  const i = n.length, s = dt(n, (o) => dt(o, (a) => a.length === 1));
  if (e)
    return function(o) {
      const a = L(o, (u) => u.GATE);
      for (let u = 0; u < i; u++) {
        const l = n[u], h = l.length, d = a[u];
        if (!(d !== void 0 && d.call(this) === !1))
          e: for (let f = 0; f < h; f++) {
            const A = l[f], w = A.length;
            for (let N = 0; N < w; N++) {
              const y = this.LA(N + 1);
              if (t(y, A[N]) === !1)
                continue e;
            }
            return u;
          }
      }
    };
  if (s && !r) {
    const o = L(n, (u) => ht(u)), a = qe(o, (u, l, h) => (F(l, (d) => {
      S(u, d.tokenTypeIdx) || (u[d.tokenTypeIdx] = h), F(d.categoryMatches, (f) => {
        S(u, f) || (u[f] = h);
      });
    }), u), {});
    return function() {
      const u = this.LA(1);
      return a[u.tokenTypeIdx];
    };
  } else
    return function() {
      for (let o = 0; o < i; o++) {
        const a = n[o], u = a.length;
        e: for (let l = 0; l < u; l++) {
          const h = a[l], d = h.length;
          for (let f = 0; f < d; f++) {
            const A = this.LA(f + 1);
            if (t(A, h[f]) === !1)
              continue e;
          }
          return o;
        }
      }
    };
}
function Hy(n, e, t) {
  const r = dt(n, (s) => s.length === 1), i = n.length;
  if (r && !t) {
    const s = ht(n);
    if (s.length === 1 && te(s[0].categoryMatches)) {
      const a = s[0].tokenTypeIdx;
      return function() {
        return this.LA(1).tokenTypeIdx === a;
      };
    } else {
      const o = qe(s, (a, u, l) => (a[u.tokenTypeIdx] = !0, F(u.categoryMatches, (h) => {
        a[h] = !0;
      }), a), []);
      return function() {
        const a = this.LA(1);
        return o[a.tokenTypeIdx] === !0;
      };
    }
  } else
    return function() {
      e: for (let s = 0; s < i; s++) {
        const o = n[s], a = o.length;
        for (let u = 0; u < a; u++) {
          const l = this.LA(u + 1);
          if (e(l, o[u]) === !1)
            continue e;
        }
        return !0;
      }
      return !1;
    };
}
class jy extends qi {
  constructor(e, t, r) {
    super(), this.topProd = e, this.targetOccurrence = t, this.targetProdType = r;
  }
  startWalking() {
    return this.walk(this.topProd), this.restDef;
  }
  checkIsTarget(e, t, r, i) {
    return e.idx === this.targetOccurrence && this.targetProdType === t ? (this.restDef = r.concat(i), !0) : !1;
  }
  walkOption(e, t, r) {
    this.checkIsTarget(e, ae.OPTION, t, r) || super.walkOption(e, t, r);
  }
  walkAtLeastOne(e, t, r) {
    this.checkIsTarget(e, ae.REPETITION_MANDATORY, t, r) || super.walkOption(e, t, r);
  }
  walkAtLeastOneSep(e, t, r) {
    this.checkIsTarget(e, ae.REPETITION_MANDATORY_WITH_SEPARATOR, t, r) || super.walkOption(e, t, r);
  }
  walkMany(e, t, r) {
    this.checkIsTarget(e, ae.REPETITION, t, r) || super.walkOption(e, t, r);
  }
  walkManySep(e, t, r) {
    this.checkIsTarget(e, ae.REPETITION_WITH_SEPARATOR, t, r) || super.walkOption(e, t, r);
  }
}
class lc extends ar {
  constructor(e, t, r) {
    super(), this.targetOccurrence = e, this.targetProdType = t, this.targetRef = r, this.result = [];
  }
  checkIsTarget(e, t) {
    e.idx === this.targetOccurrence && this.targetProdType === t && (this.targetRef === void 0 || e === this.targetRef) && (this.result = e.definition);
  }
  visitOption(e) {
    this.checkIsTarget(e, ae.OPTION);
  }
  visitRepetition(e) {
    this.checkIsTarget(e, ae.REPETITION);
  }
  visitRepetitionMandatory(e) {
    this.checkIsTarget(e, ae.REPETITION_MANDATORY);
  }
  visitRepetitionMandatoryWithSeparator(e) {
    this.checkIsTarget(e, ae.REPETITION_MANDATORY_WITH_SEPARATOR);
  }
  visitRepetitionWithSeparator(e) {
    this.checkIsTarget(e, ae.REPETITION_WITH_SEPARATOR);
  }
  visitAlternation(e) {
    this.checkIsTarget(e, ae.ALTERNATION);
  }
}
function Xa(n) {
  const e = new Array(n);
  for (let t = 0; t < n; t++)
    e[t] = [];
  return e;
}
function ms(n) {
  let e = [""];
  for (let t = 0; t < n.length; t++) {
    const r = n[t], i = [];
    for (let s = 0; s < e.length; s++) {
      const o = e[s];
      i.push(o + "_" + r.tokenTypeIdx);
      for (let a = 0; a < r.categoryMatches.length; a++) {
        const u = "_" + r.categoryMatches[a];
        i.push(o + u);
      }
    }
    e = i;
  }
  return e;
}
function Wy(n, e, t) {
  for (let r = 0; r < n.length; r++) {
    if (r === t)
      continue;
    const i = n[r];
    for (let s = 0; s < e.length; s++) {
      const o = e[s];
      if (i[o] === !0)
        return !1;
    }
  }
  return !0;
}
function hc(n, e) {
  const t = L(n, (o) => Rs([o], 1)), r = Xa(t.length), i = L(t, (o) => {
    const a = {};
    return F(o, (u) => {
      const l = ms(u.partialPath);
      F(l, (h) => {
        a[h] = !0;
      });
    }), a;
  });
  let s = t;
  for (let o = 1; o <= e; o++) {
    const a = s;
    s = Xa(a.length);
    for (let u = 0; u < a.length; u++) {
      const l = a[u];
      for (let h = 0; h < l.length; h++) {
        const d = l[h].partialPath, f = l[h].suffixDef, A = ms(d);
        if (Wy(i, A, u) || te(f) || d.length === e) {
          const N = r[u];
          if (Ns(N, d) === !1) {
            N.push(d);
            for (let y = 0; y < A.length; y++) {
              const T = A[y];
              i[u][T] = !0;
            }
          }
        } else {
          const N = Rs(f, o + 1, d);
          s[u] = s[u].concat(N), F(N, (y) => {
            const T = ms(y.partialPath);
            F(T, (C) => {
              i[u][C] = !0;
            });
          });
        }
      }
    }
  }
  return r;
}
function lo(n, e, t, r) {
  const i = new lc(n, ae.ALTERNATION, r);
  return e.accept(i), hc(i.result, t);
}
function ho(n, e, t, r) {
  const i = new lc(n, t);
  e.accept(i);
  const s = i.result, a = new jy(e, n, t).startWalking(), u = new Ke({ definition: s }), l = new Ke({ definition: a });
  return hc([u, l], r);
}
function Ns(n, e) {
  e: for (let t = 0; t < n.length; t++) {
    const r = n[t];
    if (r.length === e.length) {
      for (let i = 0; i < r.length; i++) {
        const s = e[i], o = r[i];
        if ((s === o || o.categoryMatchesMap[s.tokenTypeIdx] !== void 0) === !1)
          continue e;
      }
      return !0;
    }
  }
  return !1;
}
function Yy(n, e) {
  return n.length < e.length && dt(n, (t, r) => {
    const i = e[r];
    return t === i || i.categoryMatchesMap[t.tokenTypeIdx];
  });
}
function dc(n) {
  return dt(n, (e) => dt(e, (t) => dt(t, (r) => te(r.categoryMatches))));
}
function Ky(n) {
  const e = n.lookaheadStrategy.validate({
    rules: n.rules,
    tokenTypes: n.tokenTypes,
    grammarName: n.grammarName
  });
  return L(e, (t) => Object.assign({ type: Be.CUSTOM_LOOKAHEAD_VALIDATION }, t));
}
function Vy(n, e, t, r) {
  const i = nt(n, (u) => zy(u, t)), s = oT(n, e, t), o = nt(n, (u) => nT(u, t)), a = nt(n, (u) => Qy(u, n, r, t));
  return i.concat(s, o, a);
}
function zy(n, e) {
  const t = new Xy();
  n.accept(t);
  const r = t.allProductions, i = ag(r, qy), s = yt(i, (a) => a.length > 1);
  return L(Ie(s), (a) => {
    const u = pt(a), l = e.buildDuplicateFoundError(n, a), h = At(u), d = {
      message: l,
      type: Be.DUPLICATE_PRODUCTIONS,
      ruleName: n.name,
      dslName: h,
      occurrence: u.idx
    }, f = fc(u);
    return f && (d.parameter = f), d;
  });
}
function qy(n) {
  return `${At(n)}_#_${n.idx}_#_${fc(n)}`;
}
function fc(n) {
  return n instanceof oe ? n.terminalType.name : n instanceof Xe ? n.nonTerminalName : "";
}
class Xy extends ar {
  constructor() {
    super(...arguments), this.allProductions = [];
  }
  visitNonTerminal(e) {
    this.allProductions.push(e);
  }
  visitOption(e) {
    this.allProductions.push(e);
  }
  visitRepetitionWithSeparator(e) {
    this.allProductions.push(e);
  }
  visitRepetitionMandatory(e) {
    this.allProductions.push(e);
  }
  visitRepetitionMandatoryWithSeparator(e) {
    this.allProductions.push(e);
  }
  visitRepetition(e) {
    this.allProductions.push(e);
  }
  visitAlternation(e) {
    this.allProductions.push(e);
  }
  visitTerminal(e) {
    this.allProductions.push(e);
  }
}
function Qy(n, e, t, r) {
  const i = [];
  if (qe(e, (o, a) => a.name === n.name ? o + 1 : o, 0) > 1) {
    const o = r.buildDuplicateRuleNameError({
      topLevelRule: n,
      grammarName: t
    });
    i.push({
      message: o,
      type: Be.DUPLICATE_RULE_NAME,
      ruleName: n.name
    });
  }
  return i;
}
function Zy(n, e, t) {
  const r = [];
  let i;
  return Ge(e, n) || (i = `Invalid rule override, rule: ->${n}<- cannot be overridden in the grammar: ->${t}<-as it is not defined in any of the super grammars `, r.push({
    message: i,
    type: Be.INVALID_RULE_OVERRIDE,
    ruleName: n
  })), r;
}
function pc(n, e, t, r = []) {
  const i = [], s = yi(e.definition);
  if (te(s))
    return [];
  {
    const o = n.name;
    Ge(s, n) && i.push({
      message: t.buildLeftRecursionError({
        topLevelRule: n,
        leftRecursionPath: r
      }),
      type: Be.LEFT_RECURSION,
      ruleName: o
    });
    const u = Vi(s, r.concat([n])), l = nt(u, (h) => {
      const d = Ne(r);
      return d.push(h), pc(n, h, t, d);
    });
    return i.concat(l);
  }
}
function yi(n) {
  let e = [];
  if (te(n))
    return e;
  const t = pt(n);
  if (t instanceof Xe)
    e.push(t.referencedRule);
  else if (t instanceof Ke || t instanceof We || t instanceof Nt || t instanceof Pt || t instanceof Tt || t instanceof ve)
    e = e.concat(yi(t.definition));
  else if (t instanceof Et)
    e = ht(L(t.definition, (s) => yi(s.definition)));
  else if (!(t instanceof oe)) throw Error("non exhaustive match");
  const r = bi(t), i = n.length > 1;
  if (r && i) {
    const s = Re(n);
    return e.concat(yi(s));
  } else
    return e;
}
class fo extends ar {
  constructor() {
    super(...arguments), this.alternations = [];
  }
  visitAlternation(e) {
    this.alternations.push(e);
  }
}
function Jy(n, e) {
  const t = new fo();
  n.accept(t);
  const r = t.alternations;
  return nt(r, (s) => {
    const o = Fr(s.definition);
    return nt(o, (a, u) => {
      const l = uc([a], [], Qr, 1);
      return te(l) ? [
        {
          message: e.buildEmptyAlternationError({
            topLevelRule: n,
            alternation: s,
            emptyChoiceIdx: u
          }),
          type: Be.NONE_LAST_EMPTY_ALT,
          ruleName: n.name,
          occurrence: s.idx,
          alternative: u + 1
        }
      ] : [];
    });
  });
}
function eT(n, e, t) {
  const r = new fo();
  n.accept(r);
  let i = r.alternations;
  return i = zi(i, (o) => o.ignoreAmbiguities === !0), nt(i, (o) => {
    const a = o.idx, u = o.maxLookahead || e, l = lo(a, n, u, o), h = iT(l, o, n, t), d = sT(l, o, n, t);
    return h.concat(d);
  });
}
class tT extends ar {
  constructor() {
    super(...arguments), this.allProductions = [];
  }
  visitRepetitionWithSeparator(e) {
    this.allProductions.push(e);
  }
  visitRepetitionMandatory(e) {
    this.allProductions.push(e);
  }
  visitRepetitionMandatoryWithSeparator(e) {
    this.allProductions.push(e);
  }
  visitRepetition(e) {
    this.allProductions.push(e);
  }
}
function nT(n, e) {
  const t = new fo();
  n.accept(t);
  const r = t.alternations;
  return nt(r, (s) => s.definition.length > 255 ? [
    {
      message: e.buildTooManyAlternativesError({
        topLevelRule: n,
        alternation: s
      }),
      type: Be.TOO_MANY_ALTS,
      ruleName: n.name,
      occurrence: s.idx
    }
  ] : []);
}
function rT(n, e, t) {
  const r = [];
  return F(n, (i) => {
    const s = new tT();
    i.accept(s);
    const o = s.allProductions;
    F(o, (a) => {
      const u = cc(a), l = a.maxLookahead || e, h = a.idx, f = ho(h, i, u, l)[0];
      if (te(ht(f))) {
        const A = t.buildEmptyRepetitionError({
          topLevelRule: i,
          repetition: a
        });
        r.push({
          message: A,
          type: Be.NO_NON_EMPTY_LOOKAHEAD,
          ruleName: i.name
        });
      }
    });
  }), r;
}
function iT(n, e, t, r) {
  const i = [], s = qe(n, (a, u, l) => (e.definition[l].ignoreAmbiguities === !0 || F(u, (h) => {
    const d = [l];
    F(n, (f, A) => {
      l !== A && Ns(f, h) && // ignore (skip) ambiguities with this "other" alternative
      e.definition[A].ignoreAmbiguities !== !0 && d.push(A);
    }), d.length > 1 && !Ns(i, h) && (i.push(h), a.push({
      alts: d,
      path: h
    }));
  }), a), []);
  return L(s, (a) => {
    const u = L(a.alts, (h) => h + 1);
    return {
      message: r.buildAlternationAmbiguityError({
        topLevelRule: t,
        alternation: e,
        ambiguityIndices: u,
        prefixPath: a.path
      }),
      type: Be.AMBIGUOUS_ALTS,
      ruleName: t.name,
      occurrence: e.idx,
      alternatives: a.alts
    };
  });
}
function sT(n, e, t, r) {
  const i = qe(n, (o, a, u) => {
    const l = L(a, (h) => ({ idx: u, path: h }));
    return o.concat(l);
  }, []);
  return qr(nt(i, (o) => {
    if (e.definition[o.idx].ignoreAmbiguities === !0)
      return [];
    const u = o.idx, l = o.path, h = at(i, (f) => (
      // ignore (skip) ambiguities with this "other" alternative
      e.definition[f.idx].ignoreAmbiguities !== !0 && f.idx < u && // checking for strict prefix because identical lookaheads
      // will be be detected using a different validation.
      Yy(f.path, l)
    ));
    return L(h, (f) => {
      const A = [f.idx + 1, u + 1], w = e.idx === 0 ? "" : e.idx;
      return {
        message: r.buildAlternationPrefixAmbiguityError({
          topLevelRule: t,
          alternation: e,
          ambiguityIndices: A,
          prefixPath: f.path
        }),
        type: Be.AMBIGUOUS_PREFIX_ALTS,
        ruleName: t.name,
        occurrence: w,
        alternatives: A
      };
    });
  }));
}
function oT(n, e, t) {
  const r = [], i = L(e, (s) => s.name);
  return F(n, (s) => {
    const o = s.name;
    if (Ge(i, o)) {
      const a = t.buildNamespaceConflictError(s);
      r.push({
        message: a,
        type: Be.CONFLICT_TOKENS_RULES_NAMESPACE,
        ruleName: o
      });
    }
  }), r;
}
function aT(n) {
  const e = oo(n, {
    errMsgProvider: Py
  }), t = {};
  return F(n.rules, (r) => {
    t[r.name] = r;
  }), Ly(t, e.errMsgProvider);
}
function uT(n) {
  return n = oo(n, {
    errMsgProvider: dn
  }), Vy(n.rules, n.tokenTypes, n.errMsgProvider, n.grammarName);
}
const mc = "MismatchedTokenException", gc = "NoViableAltException", yc = "EarlyExitException", Tc = "NotAllInputParsedException", Ec = [
  mc,
  gc,
  yc,
  Tc
];
Object.freeze(Ec);
function _i(n) {
  return Ge(Ec, n.name);
}
class Ji extends Error {
  constructor(e, t) {
    super(e), this.token = t, this.resyncedTokens = [], Object.setPrototypeOf(this, new.target.prototype), Error.captureStackTrace && Error.captureStackTrace(this, this.constructor);
  }
}
class Cc extends Ji {
  constructor(e, t, r) {
    super(e, t), this.previousToken = r, this.name = mc;
  }
}
class cT extends Ji {
  constructor(e, t, r) {
    super(e, t), this.previousToken = r, this.name = gc;
  }
}
class lT extends Ji {
  constructor(e, t) {
    super(e, t), this.name = Tc;
  }
}
class hT extends Ji {
  constructor(e, t, r) {
    super(e, t), this.previousToken = r, this.name = yc;
  }
}
const gs = {}, Ac = "InRuleRecoveryException";
class dT extends Error {
  constructor(e) {
    super(e), this.name = Ac;
  }
}
class fT {
  initRecoverable(e) {
    this.firstAfterRepMap = {}, this.resyncFollows = {}, this.recoveryEnabled = S(e, "recoveryEnabled") ? e.recoveryEnabled : Bt.recoveryEnabled, this.recoveryEnabled && (this.attemptInRepetitionRecovery = pT);
  }
  getTokenToInsert(e) {
    const t = Qi(e, "", NaN, NaN, NaN, NaN, NaN, NaN);
    return t.isInsertedInRecovery = !0, t;
  }
  canTokenTypeBeInsertedInRecovery(e) {
    return !0;
  }
  canTokenTypeBeDeletedInRecovery(e) {
    return !0;
  }
  tryInRepetitionRecovery(e, t, r, i) {
    const s = this.findReSyncTokenType(), o = this.exportLexerState(), a = [];
    let u = !1;
    const l = this.LA(1);
    let h = this.LA(1);
    const d = () => {
      const f = this.LA(0), A = this.errorMessageProvider.buildMismatchTokenMessage({
        expected: i,
        actual: l,
        previous: f,
        ruleName: this.getCurrRuleFullName()
      }), w = new Cc(A, l, this.LA(0));
      w.resyncedTokens = Fr(a), this.SAVE_ERROR(w);
    };
    for (; !u; )
      if (this.tokenMatcher(h, i)) {
        d();
        return;
      } else if (r.call(this)) {
        d(), e.apply(this, t);
        return;
      } else this.tokenMatcher(h, s) ? u = !0 : (h = this.SKIP_TOKEN(), this.addToResyncTokens(h, a));
    this.importLexerState(o);
  }
  shouldInRepetitionRecoveryBeTried(e, t, r) {
    return !(r === !1 || this.tokenMatcher(this.LA(1), e) || this.isBackTracking() || this.canPerformInRuleRecovery(e, this.getFollowsForInRuleRecovery(e, t)));
  }
  // Error Recovery functionality
  getFollowsForInRuleRecovery(e, t) {
    const r = this.getCurrentGrammarPath(e, t);
    return this.getNextPossibleTokenTypes(r);
  }
  tryInRuleRecovery(e, t) {
    if (this.canRecoverWithSingleTokenInsertion(e, t))
      return this.getTokenToInsert(e);
    if (this.canRecoverWithSingleTokenDeletion(e)) {
      const r = this.SKIP_TOKEN();
      return this.consumeToken(), r;
    }
    throw new dT("sad sad panda");
  }
  canPerformInRuleRecovery(e, t) {
    return this.canRecoverWithSingleTokenInsertion(e, t) || this.canRecoverWithSingleTokenDeletion(e);
  }
  canRecoverWithSingleTokenInsertion(e, t) {
    if (!this.canTokenTypeBeInsertedInRecovery(e) || te(t))
      return !1;
    const r = this.LA(1);
    return Yn(t, (s) => this.tokenMatcher(r, s)) !== void 0;
  }
  canRecoverWithSingleTokenDeletion(e) {
    return this.canTokenTypeBeDeletedInRecovery(e) ? this.tokenMatcher(this.LA(2), e) : !1;
  }
  isInCurrentRuleReSyncSet(e) {
    const t = this.getCurrFollowKey(), r = this.getFollowSetFromFollowKey(t);
    return Ge(r, e);
  }
  findReSyncTokenType() {
    const e = this.flattenFollowSet();
    let t = this.LA(1), r = 2;
    for (; ; ) {
      const i = Yn(e, (s) => Ny(t, s));
      if (i !== void 0)
        return i;
      t = this.LA(r), r++;
    }
  }
  getCurrFollowKey() {
    if (this.RULE_STACK.length === 1)
      return gs;
    const e = this.getLastExplicitRuleShortName(), t = this.getLastExplicitRuleOccurrenceIndex(), r = this.getPreviousExplicitRuleShortName();
    return {
      ruleName: this.shortRuleNameToFullName(e),
      idxInCallingRule: t,
      inRule: this.shortRuleNameToFullName(r)
    };
  }
  buildFullFollowKeyStack() {
    const e = this.RULE_STACK, t = this.RULE_OCCURRENCE_STACK;
    return L(e, (r, i) => i === 0 ? gs : {
      ruleName: this.shortRuleNameToFullName(r),
      idxInCallingRule: t[i],
      inRule: this.shortRuleNameToFullName(e[i - 1])
    });
  }
  flattenFollowSet() {
    const e = L(this.buildFullFollowKeyStack(), (t) => this.getFollowSetFromFollowKey(t));
    return ht(e);
  }
  getFollowSetFromFollowKey(e) {
    if (e === gs)
      return [vt];
    const t = e.ruleName + e.idxInCallingRule + Qu + e.inRule;
    return this.resyncFollows[t];
  }
  // It does not make any sense to include a virtual EOF token in the list of resynced tokens
  // as EOF does not really exist and thus does not contain any useful information (line/column numbers)
  addToResyncTokens(e, t) {
    return this.tokenMatcher(e, vt) || t.push(e), t;
  }
  reSyncTo(e) {
    const t = [];
    let r = this.LA(1);
    for (; this.tokenMatcher(r, e) === !1; )
      r = this.SKIP_TOKEN(), this.addToResyncTokens(r, t);
    return Fr(t);
  }
  attemptInRepetitionRecovery(e, t, r, i, s, o, a) {
  }
  getCurrentGrammarPath(e, t) {
    const r = this.getHumanReadableRuleStack(), i = Ne(this.RULE_OCCURRENCE_STACK);
    return {
      ruleStack: r,
      occurrenceStack: i,
      lastTok: e,
      lastTokOccurrence: t
    };
  }
  getHumanReadableRuleStack() {
    return L(this.RULE_STACK, (e) => this.shortRuleNameToFullName(e));
  }
}
function pT(n, e, t, r, i, s, o) {
  const a = this.getKeyForAutomaticLookahead(r, i);
  let u = this.firstAfterRepMap[a];
  if (u === void 0) {
    const f = this.getCurrRuleFullName(), A = this.getGAstProductions()[f];
    u = new s(A, i).startWalking(), this.firstAfterRepMap[a] = u;
  }
  let l = u.token, h = u.occurrence;
  const d = u.isEndOfRule;
  this.RULE_STACK.length === 1 && d && l === void 0 && (l = vt, h = 1), !(l === void 0 || h === void 0) && this.shouldInRepetitionRecoveryBeTried(l, h, o) && this.tryInRepetitionRecovery(n, e, t, l);
}
const mT = 4, sn = 8, bc = 1 << sn, wc = 2 << sn, Ps = 3 << sn, Ls = 4 << sn, Ss = 5 << sn, Ti = 6 << sn;
function ys(n, e, t) {
  return t | e | n;
}
class gT {
  constructor(e) {
    var t;
    this.maxLookahead = (t = e?.maxLookahead) !== null && t !== void 0 ? t : Bt.maxLookahead;
  }
  validate(e) {
    const t = this.validateNoLeftRecursion(e.rules);
    if (te(t)) {
      const r = this.validateEmptyOrAlternatives(e.rules), i = this.validateAmbiguousAlternationAlternatives(e.rules, this.maxLookahead), s = this.validateSomeNonEmptyLookaheadPath(e.rules, this.maxLookahead);
      return [
        ...t,
        ...r,
        ...i,
        ...s
      ];
    }
    return t;
  }
  validateNoLeftRecursion(e) {
    return nt(e, (t) => pc(t, t, dn));
  }
  validateEmptyOrAlternatives(e) {
    return nt(e, (t) => Jy(t, dn));
  }
  validateAmbiguousAlternationAlternatives(e, t) {
    return nt(e, (r) => eT(r, t, dn));
  }
  validateSomeNonEmptyLookaheadPath(e, t) {
    return rT(e, t, dn);
  }
  buildLookaheadForAlternation(e) {
    return By(e.prodOccurrence, e.rule, e.maxLookahead, e.hasPredicates, e.dynamicTokensEnabled, Gy);
  }
  buildLookaheadForOptional(e) {
    return $y(e.prodOccurrence, e.rule, e.maxLookahead, e.dynamicTokensEnabled, cc(e.prodType), Hy);
  }
}
class yT {
  initLooksAhead(e) {
    this.dynamicTokensEnabled = S(e, "dynamicTokensEnabled") ? e.dynamicTokensEnabled : Bt.dynamicTokensEnabled, this.maxLookahead = S(e, "maxLookahead") ? e.maxLookahead : Bt.maxLookahead, this.lookaheadStrategy = S(e, "lookaheadStrategy") ? e.lookaheadStrategy : new gT({ maxLookahead: this.maxLookahead }), this.lookAheadFuncsCache = /* @__PURE__ */ new Map();
  }
  preComputeLookaheadFunctions(e) {
    F(e, (t) => {
      this.TRACE_INIT(`${t.name} Rule Lookahead`, () => {
        const { alternation: r, repetition: i, option: s, repetitionMandatory: o, repetitionMandatoryWithSeparator: a, repetitionWithSeparator: u } = ET(t);
        F(r, (l) => {
          const h = l.idx === 0 ? "" : l.idx;
          this.TRACE_INIT(`${At(l)}${h}`, () => {
            const d = this.lookaheadStrategy.buildLookaheadForAlternation({
              prodOccurrence: l.idx,
              rule: t,
              maxLookahead: l.maxLookahead || this.maxLookahead,
              hasPredicates: l.hasPredicates,
              dynamicTokensEnabled: this.dynamicTokensEnabled
            }), f = ys(this.fullRuleNameToShort[t.name], bc, l.idx);
            this.setLaFuncCache(f, d);
          });
        }), F(i, (l) => {
          this.computeLookaheadFunc(t, l.idx, Ps, "Repetition", l.maxLookahead, At(l));
        }), F(s, (l) => {
          this.computeLookaheadFunc(t, l.idx, wc, "Option", l.maxLookahead, At(l));
        }), F(o, (l) => {
          this.computeLookaheadFunc(t, l.idx, Ls, "RepetitionMandatory", l.maxLookahead, At(l));
        }), F(a, (l) => {
          this.computeLookaheadFunc(t, l.idx, Ti, "RepetitionMandatoryWithSeparator", l.maxLookahead, At(l));
        }), F(u, (l) => {
          this.computeLookaheadFunc(t, l.idx, Ss, "RepetitionWithSeparator", l.maxLookahead, At(l));
        });
      });
    });
  }
  computeLookaheadFunc(e, t, r, i, s, o) {
    this.TRACE_INIT(`${o}${t === 0 ? "" : t}`, () => {
      const a = this.lookaheadStrategy.buildLookaheadForOptional({
        prodOccurrence: t,
        rule: e,
        maxLookahead: s || this.maxLookahead,
        dynamicTokensEnabled: this.dynamicTokensEnabled,
        prodType: i
      }), u = ys(this.fullRuleNameToShort[e.name], r, t);
      this.setLaFuncCache(u, a);
    });
  }
  // this actually returns a number, but it is always used as a string (object prop key)
  getKeyForAutomaticLookahead(e, t) {
    const r = this.getLastExplicitRuleShortName();
    return ys(r, e, t);
  }
  getLaFuncFromCache(e) {
    return this.lookAheadFuncsCache.get(e);
  }
  /* istanbul ignore next */
  setLaFuncCache(e, t) {
    this.lookAheadFuncsCache.set(e, t);
  }
}
class TT extends ar {
  constructor() {
    super(...arguments), this.dslMethods = {
      option: [],
      alternation: [],
      repetition: [],
      repetitionWithSeparator: [],
      repetitionMandatory: [],
      repetitionMandatoryWithSeparator: []
    };
  }
  reset() {
    this.dslMethods = {
      option: [],
      alternation: [],
      repetition: [],
      repetitionWithSeparator: [],
      repetitionMandatory: [],
      repetitionMandatoryWithSeparator: []
    };
  }
  visitOption(e) {
    this.dslMethods.option.push(e);
  }
  visitRepetitionWithSeparator(e) {
    this.dslMethods.repetitionWithSeparator.push(e);
  }
  visitRepetitionMandatory(e) {
    this.dslMethods.repetitionMandatory.push(e);
  }
  visitRepetitionMandatoryWithSeparator(e) {
    this.dslMethods.repetitionMandatoryWithSeparator.push(e);
  }
  visitRepetition(e) {
    this.dslMethods.repetition.push(e);
  }
  visitAlternation(e) {
    this.dslMethods.alternation.push(e);
  }
}
const di = new TT();
function ET(n) {
  di.reset(), n.accept(di);
  const e = di.dslMethods;
  return di.reset(), e;
}
function Qa(n, e) {
  isNaN(n.startOffset) === !0 ? (n.startOffset = e.startOffset, n.endOffset = e.endOffset) : n.endOffset < e.endOffset && (n.endOffset = e.endOffset);
}
function Za(n, e) {
  isNaN(n.startOffset) === !0 ? (n.startOffset = e.startOffset, n.startColumn = e.startColumn, n.startLine = e.startLine, n.endOffset = e.endOffset, n.endColumn = e.endColumn, n.endLine = e.endLine) : n.endOffset < e.endOffset && (n.endOffset = e.endOffset, n.endColumn = e.endColumn, n.endLine = e.endLine);
}
function CT(n, e, t) {
  n.children[t] === void 0 ? n.children[t] = [e] : n.children[t].push(e);
}
function AT(n, e, t) {
  n.children[e] === void 0 ? n.children[e] = [t] : n.children[e].push(t);
}
const bT = "name";
function Ic(n, e) {
  Object.defineProperty(n, bT, {
    enumerable: !1,
    configurable: !0,
    writable: !1,
    value: e
  });
}
function wT(n, e) {
  const t = st(n), r = t.length;
  for (let i = 0; i < r; i++) {
    const s = t[i], o = n[s], a = o.length;
    for (let u = 0; u < a; u++) {
      const l = o[u];
      l.tokenTypeIdx === void 0 && this[l.name](l.children, e);
    }
  }
}
function IT(n, e) {
  const t = function() {
  };
  Ic(t, n + "BaseSemantics");
  const r = {
    visit: function(i, s) {
      if (V(i) && (i = i[0]), !Ut(i))
        return this[i.name](i.children, s);
    },
    validateVisitor: function() {
      const i = OT(this, e);
      if (!te(i)) {
        const s = L(i, (o) => o.msg);
        throw Error(`Errors Detected in CST Visitor <${this.constructor.name}>:
	${s.join(`

`).replace(/\n/g, `
	`)}`);
      }
    }
  };
  return t.prototype = r, t.prototype.constructor = t, t._RULE_NAMES = e, t;
}
function vT(n, e, t) {
  const r = function() {
  };
  Ic(r, n + "BaseSemanticsWithDefaults");
  const i = Object.create(t.prototype);
  return F(e, (s) => {
    i[s] = wT;
  }), r.prototype = i, r.prototype.constructor = r, r;
}
var Ms;
(function(n) {
  n[n.REDUNDANT_METHOD = 0] = "REDUNDANT_METHOD", n[n.MISSING_METHOD = 1] = "MISSING_METHOD";
})(Ms || (Ms = {}));
function OT(n, e) {
  return _T(n, e);
}
function _T(n, e) {
  const t = at(e, (i) => $t(n[i]) === !1), r = L(t, (i) => ({
    msg: `Missing visitor method: <${i}> on ${n.constructor.name} CST Visitor.`,
    type: Ms.MISSING_METHOD,
    methodName: i
  }));
  return qr(r);
}
class xT {
  initTreeBuilder(e) {
    if (this.CST_STACK = [], this.outputCst = e.outputCst, this.nodeLocationTracking = S(e, "nodeLocationTracking") ? e.nodeLocationTracking : Bt.nodeLocationTracking, !this.outputCst)
      this.cstInvocationStateUpdate = be, this.cstFinallyStateUpdate = be, this.cstPostTerminal = be, this.cstPostNonTerminal = be, this.cstPostRule = be;
    else if (/full/i.test(this.nodeLocationTracking))
      this.recoveryEnabled ? (this.setNodeLocationFromToken = Za, this.setNodeLocationFromNode = Za, this.cstPostRule = be, this.setInitialNodeLocation = this.setInitialNodeLocationFullRecovery) : (this.setNodeLocationFromToken = be, this.setNodeLocationFromNode = be, this.cstPostRule = this.cstPostRuleFull, this.setInitialNodeLocation = this.setInitialNodeLocationFullRegular);
    else if (/onlyOffset/i.test(this.nodeLocationTracking))
      this.recoveryEnabled ? (this.setNodeLocationFromToken = Qa, this.setNodeLocationFromNode = Qa, this.cstPostRule = be, this.setInitialNodeLocation = this.setInitialNodeLocationOnlyOffsetRecovery) : (this.setNodeLocationFromToken = be, this.setNodeLocationFromNode = be, this.cstPostRule = this.cstPostRuleOnlyOffset, this.setInitialNodeLocation = this.setInitialNodeLocationOnlyOffsetRegular);
    else if (/none/i.test(this.nodeLocationTracking))
      this.setNodeLocationFromToken = be, this.setNodeLocationFromNode = be, this.cstPostRule = be, this.setInitialNodeLocation = be;
    else
      throw Error(`Invalid <nodeLocationTracking> config option: "${e.nodeLocationTracking}"`);
  }
  setInitialNodeLocationOnlyOffsetRecovery(e) {
    e.location = {
      startOffset: NaN,
      endOffset: NaN
    };
  }
  setInitialNodeLocationOnlyOffsetRegular(e) {
    e.location = {
      // without error recovery the starting Location of a new CstNode is guaranteed
      // To be the next Token's startOffset (for valid inputs).
      // For invalid inputs there won't be any CSTOutput so this potential
      // inaccuracy does not matter
      startOffset: this.LA(1).startOffset,
      endOffset: NaN
    };
  }
  setInitialNodeLocationFullRecovery(e) {
    e.location = {
      startOffset: NaN,
      startLine: NaN,
      startColumn: NaN,
      endOffset: NaN,
      endLine: NaN,
      endColumn: NaN
    };
  }
  /**
       *  @see setInitialNodeLocationOnlyOffsetRegular for explanation why this work
  
       * @param cstNode
       */
  setInitialNodeLocationFullRegular(e) {
    const t = this.LA(1);
    e.location = {
      startOffset: t.startOffset,
      startLine: t.startLine,
      startColumn: t.startColumn,
      endOffset: NaN,
      endLine: NaN,
      endColumn: NaN
    };
  }
  cstInvocationStateUpdate(e) {
    const t = {
      name: e,
      children: /* @__PURE__ */ Object.create(null)
    };
    this.setInitialNodeLocation(t), this.CST_STACK.push(t);
  }
  cstFinallyStateUpdate() {
    this.CST_STACK.pop();
  }
  cstPostRuleFull(e) {
    const t = this.LA(0), r = e.location;
    r.startOffset <= t.startOffset ? (r.endOffset = t.endOffset, r.endLine = t.endLine, r.endColumn = t.endColumn) : (r.startOffset = NaN, r.startLine = NaN, r.startColumn = NaN);
  }
  cstPostRuleOnlyOffset(e) {
    const t = this.LA(0), r = e.location;
    r.startOffset <= t.startOffset ? r.endOffset = t.endOffset : r.startOffset = NaN;
  }
  cstPostTerminal(e, t) {
    const r = this.CST_STACK[this.CST_STACK.length - 1];
    CT(r, t, e), this.setNodeLocationFromToken(r.location, t);
  }
  cstPostNonTerminal(e, t) {
    const r = this.CST_STACK[this.CST_STACK.length - 1];
    AT(r, t, e), this.setNodeLocationFromNode(r.location, e.location);
  }
  getBaseCstVisitorConstructor() {
    if (Ut(this.baseCstVisitorConstructor)) {
      const e = IT(this.className, st(this.gastProductionsCache));
      return this.baseCstVisitorConstructor = e, e;
    }
    return this.baseCstVisitorConstructor;
  }
  getBaseCstVisitorConstructorWithDefaults() {
    if (Ut(this.baseCstVisitorWithDefaultsConstructor)) {
      const e = vT(this.className, st(this.gastProductionsCache), this.getBaseCstVisitorConstructor());
      return this.baseCstVisitorWithDefaultsConstructor = e, e;
    }
    return this.baseCstVisitorWithDefaultsConstructor;
  }
  getLastExplicitRuleShortName() {
    const e = this.RULE_STACK;
    return e[e.length - 1];
  }
  getPreviousExplicitRuleShortName() {
    const e = this.RULE_STACK;
    return e[e.length - 2];
  }
  getLastExplicitRuleOccurrenceIndex() {
    const e = this.RULE_OCCURRENCE_STACK;
    return e[e.length - 1];
  }
}
class RT {
  initLexerAdapter() {
    this.tokVector = [], this.tokVectorLength = 0, this.currIdx = -1;
  }
  set input(e) {
    if (this.selfAnalysisDone !== !0)
      throw Error("Missing <performSelfAnalysis> invocation at the end of the Parser's constructor.");
    this.reset(), this.tokVector = e, this.tokVectorLength = e.length;
  }
  get input() {
    return this.tokVector;
  }
  // skips a token and returns the next token
  SKIP_TOKEN() {
    return this.currIdx <= this.tokVector.length - 2 ? (this.consumeToken(), this.LA(1)) : Ri;
  }
  // Lexer (accessing Token vector) related methods which can be overridden to implement lazy lexers
  // or lexers dependent on parser context.
  LA(e) {
    const t = this.currIdx + e;
    return t < 0 || this.tokVectorLength <= t ? Ri : this.tokVector[t];
  }
  consumeToken() {
    this.currIdx++;
  }
  exportLexerState() {
    return this.currIdx;
  }
  importLexerState(e) {
    this.currIdx = e;
  }
  resetLexerState() {
    this.currIdx = -1;
  }
  moveToTerminatedState() {
    this.currIdx = this.tokVector.length - 1;
  }
  getLexerPosition() {
    return this.exportLexerState();
  }
}
class NT {
  ACTION(e) {
    return e.call(this);
  }
  consume(e, t, r) {
    return this.consumeInternal(t, e, r);
  }
  subrule(e, t, r) {
    return this.subruleInternal(t, e, r);
  }
  option(e, t) {
    return this.optionInternal(t, e);
  }
  or(e, t) {
    return this.orInternal(t, e);
  }
  many(e, t) {
    return this.manyInternal(e, t);
  }
  atLeastOne(e, t) {
    return this.atLeastOneInternal(e, t);
  }
  CONSUME(e, t) {
    return this.consumeInternal(e, 0, t);
  }
  CONSUME1(e, t) {
    return this.consumeInternal(e, 1, t);
  }
  CONSUME2(e, t) {
    return this.consumeInternal(e, 2, t);
  }
  CONSUME3(e, t) {
    return this.consumeInternal(e, 3, t);
  }
  CONSUME4(e, t) {
    return this.consumeInternal(e, 4, t);
  }
  CONSUME5(e, t) {
    return this.consumeInternal(e, 5, t);
  }
  CONSUME6(e, t) {
    return this.consumeInternal(e, 6, t);
  }
  CONSUME7(e, t) {
    return this.consumeInternal(e, 7, t);
  }
  CONSUME8(e, t) {
    return this.consumeInternal(e, 8, t);
  }
  CONSUME9(e, t) {
    return this.consumeInternal(e, 9, t);
  }
  SUBRULE(e, t) {
    return this.subruleInternal(e, 0, t);
  }
  SUBRULE1(e, t) {
    return this.subruleInternal(e, 1, t);
  }
  SUBRULE2(e, t) {
    return this.subruleInternal(e, 2, t);
  }
  SUBRULE3(e, t) {
    return this.subruleInternal(e, 3, t);
  }
  SUBRULE4(e, t) {
    return this.subruleInternal(e, 4, t);
  }
  SUBRULE5(e, t) {
    return this.subruleInternal(e, 5, t);
  }
  SUBRULE6(e, t) {
    return this.subruleInternal(e, 6, t);
  }
  SUBRULE7(e, t) {
    return this.subruleInternal(e, 7, t);
  }
  SUBRULE8(e, t) {
    return this.subruleInternal(e, 8, t);
  }
  SUBRULE9(e, t) {
    return this.subruleInternal(e, 9, t);
  }
  OPTION(e) {
    return this.optionInternal(e, 0);
  }
  OPTION1(e) {
    return this.optionInternal(e, 1);
  }
  OPTION2(e) {
    return this.optionInternal(e, 2);
  }
  OPTION3(e) {
    return this.optionInternal(e, 3);
  }
  OPTION4(e) {
    return this.optionInternal(e, 4);
  }
  OPTION5(e) {
    return this.optionInternal(e, 5);
  }
  OPTION6(e) {
    return this.optionInternal(e, 6);
  }
  OPTION7(e) {
    return this.optionInternal(e, 7);
  }
  OPTION8(e) {
    return this.optionInternal(e, 8);
  }
  OPTION9(e) {
    return this.optionInternal(e, 9);
  }
  OR(e) {
    return this.orInternal(e, 0);
  }
  OR1(e) {
    return this.orInternal(e, 1);
  }
  OR2(e) {
    return this.orInternal(e, 2);
  }
  OR3(e) {
    return this.orInternal(e, 3);
  }
  OR4(e) {
    return this.orInternal(e, 4);
  }
  OR5(e) {
    return this.orInternal(e, 5);
  }
  OR6(e) {
    return this.orInternal(e, 6);
  }
  OR7(e) {
    return this.orInternal(e, 7);
  }
  OR8(e) {
    return this.orInternal(e, 8);
  }
  OR9(e) {
    return this.orInternal(e, 9);
  }
  MANY(e) {
    this.manyInternal(0, e);
  }
  MANY1(e) {
    this.manyInternal(1, e);
  }
  MANY2(e) {
    this.manyInternal(2, e);
  }
  MANY3(e) {
    this.manyInternal(3, e);
  }
  MANY4(e) {
    this.manyInternal(4, e);
  }
  MANY5(e) {
    this.manyInternal(5, e);
  }
  MANY6(e) {
    this.manyInternal(6, e);
  }
  MANY7(e) {
    this.manyInternal(7, e);
  }
  MANY8(e) {
    this.manyInternal(8, e);
  }
  MANY9(e) {
    this.manyInternal(9, e);
  }
  MANY_SEP(e) {
    this.manySepFirstInternal(0, e);
  }
  MANY_SEP1(e) {
    this.manySepFirstInternal(1, e);
  }
  MANY_SEP2(e) {
    this.manySepFirstInternal(2, e);
  }
  MANY_SEP3(e) {
    this.manySepFirstInternal(3, e);
  }
  MANY_SEP4(e) {
    this.manySepFirstInternal(4, e);
  }
  MANY_SEP5(e) {
    this.manySepFirstInternal(5, e);
  }
  MANY_SEP6(e) {
    this.manySepFirstInternal(6, e);
  }
  MANY_SEP7(e) {
    this.manySepFirstInternal(7, e);
  }
  MANY_SEP8(e) {
    this.manySepFirstInternal(8, e);
  }
  MANY_SEP9(e) {
    this.manySepFirstInternal(9, e);
  }
  AT_LEAST_ONE(e) {
    this.atLeastOneInternal(0, e);
  }
  AT_LEAST_ONE1(e) {
    return this.atLeastOneInternal(1, e);
  }
  AT_LEAST_ONE2(e) {
    this.atLeastOneInternal(2, e);
  }
  AT_LEAST_ONE3(e) {
    this.atLeastOneInternal(3, e);
  }
  AT_LEAST_ONE4(e) {
    this.atLeastOneInternal(4, e);
  }
  AT_LEAST_ONE5(e) {
    this.atLeastOneInternal(5, e);
  }
  AT_LEAST_ONE6(e) {
    this.atLeastOneInternal(6, e);
  }
  AT_LEAST_ONE7(e) {
    this.atLeastOneInternal(7, e);
  }
  AT_LEAST_ONE8(e) {
    this.atLeastOneInternal(8, e);
  }
  AT_LEAST_ONE9(e) {
    this.atLeastOneInternal(9, e);
  }
  AT_LEAST_ONE_SEP(e) {
    this.atLeastOneSepFirstInternal(0, e);
  }
  AT_LEAST_ONE_SEP1(e) {
    this.atLeastOneSepFirstInternal(1, e);
  }
  AT_LEAST_ONE_SEP2(e) {
    this.atLeastOneSepFirstInternal(2, e);
  }
  AT_LEAST_ONE_SEP3(e) {
    this.atLeastOneSepFirstInternal(3, e);
  }
  AT_LEAST_ONE_SEP4(e) {
    this.atLeastOneSepFirstInternal(4, e);
  }
  AT_LEAST_ONE_SEP5(e) {
    this.atLeastOneSepFirstInternal(5, e);
  }
  AT_LEAST_ONE_SEP6(e) {
    this.atLeastOneSepFirstInternal(6, e);
  }
  AT_LEAST_ONE_SEP7(e) {
    this.atLeastOneSepFirstInternal(7, e);
  }
  AT_LEAST_ONE_SEP8(e) {
    this.atLeastOneSepFirstInternal(8, e);
  }
  AT_LEAST_ONE_SEP9(e) {
    this.atLeastOneSepFirstInternal(9, e);
  }
  RULE(e, t, r = Ni) {
    if (Ge(this.definedRulesNames, e)) {
      const o = {
        message: dn.buildDuplicateRuleNameError({
          topLevelRule: e,
          grammarName: this.className
        }),
        type: Be.DUPLICATE_RULE_NAME,
        ruleName: e
      };
      this.definitionErrors.push(o);
    }
    this.definedRulesNames.push(e);
    const i = this.defineRule(e, t, r);
    return this[e] = i, i;
  }
  OVERRIDE_RULE(e, t, r = Ni) {
    const i = Zy(e, this.definedRulesNames, this.className);
    this.definitionErrors = this.definitionErrors.concat(i);
    const s = this.defineRule(e, t, r);
    return this[e] = s, s;
  }
  BACKTRACK(e, t) {
    return function() {
      this.isBackTrackingStack.push(1);
      const r = this.saveRecogState();
      try {
        return e.apply(this, t), !0;
      } catch (i) {
        if (_i(i))
          return !1;
        throw i;
      } finally {
        this.reloadRecogState(r), this.isBackTrackingStack.pop();
      }
    };
  }
  // GAST export APIs
  getGAstProductions() {
    return this.gastProductionsCache;
  }
  getSerializedGastProductions() {
    return Lg(Ie(this.gastProductionsCache));
  }
}
class PT {
  initRecognizerEngine(e, t) {
    if (this.className = this.constructor.name, this.shortRuleNameToFull = {}, this.fullRuleNameToShort = {}, this.ruleShortNameIdx = 256, this.tokenMatcher = Oi, this.subruleIdx = 0, this.definedRulesNames = [], this.tokensMap = {}, this.isBackTrackingStack = [], this.RULE_STACK = [], this.RULE_OCCURRENCE_STACK = [], this.gastProductionsCache = {}, S(t, "serializedGrammar"))
      throw Error(`The Parser's configuration can no longer contain a <serializedGrammar> property.
	See: https://chevrotain.io/docs/changes/BREAKING_CHANGES.html#_6-0-0
	For Further details.`);
    if (V(e)) {
      if (te(e))
        throw Error(`A Token Vocabulary cannot be empty.
	Note that the first argument for the parser constructor
	is no longer a Token vector (since v4.0).`);
      if (typeof e[0].startOffset == "number")
        throw Error(`The Parser constructor no longer accepts a token vector as the first argument.
	See: https://chevrotain.io/docs/changes/BREAKING_CHANGES.html#_4-0-0
	For Further details.`);
    }
    if (V(e))
      this.tokensMap = qe(e, (s, o) => (s[o.name] = o, s), {});
    else if (S(e, "modes") && dt(ht(Ie(e.modes)), Oy)) {
      const s = ht(Ie(e.modes)), o = ao(s);
      this.tokensMap = qe(o, (a, u) => (a[u.name] = u, a), {});
    } else if (it(e))
      this.tokensMap = Ne(e);
    else
      throw new Error("<tokensDictionary> argument must be An Array of Token constructors, A dictionary of Token constructors or an IMultiModeLexerDefinition");
    this.tokensMap.EOF = vt;
    const r = S(e, "modes") ? ht(Ie(e.modes)) : Ie(e), i = dt(r, (s) => te(s.categoryMatches));
    this.tokenMatcher = i ? Oi : Qr, Zr(Ie(this.tokensMap));
  }
  defineRule(e, t, r) {
    if (this.selfAnalysisDone)
      throw Error(`Grammar rule <${e}> may not be defined after the 'performSelfAnalysis' method has been called'
Make sure that all grammar rule definitions are done before 'performSelfAnalysis' is called.`);
    const i = S(r, "resyncEnabled") ? r.resyncEnabled : Ni.resyncEnabled, s = S(r, "recoveryValueFunc") ? r.recoveryValueFunc : Ni.recoveryValueFunc, o = this.ruleShortNameIdx << mT + sn;
    this.ruleShortNameIdx++, this.shortRuleNameToFull[o] = e, this.fullRuleNameToShort[e] = o;
    let a;
    return this.outputCst === !0 ? a = function(...h) {
      try {
        this.ruleInvocationStateUpdate(o, e, this.subruleIdx), t.apply(this, h);
        const d = this.CST_STACK[this.CST_STACK.length - 1];
        return this.cstPostRule(d), d;
      } catch (d) {
        return this.invokeRuleCatch(d, i, s);
      } finally {
        this.ruleFinallyStateUpdate();
      }
    } : a = function(...h) {
      try {
        return this.ruleInvocationStateUpdate(o, e, this.subruleIdx), t.apply(this, h);
      } catch (d) {
        return this.invokeRuleCatch(d, i, s);
      } finally {
        this.ruleFinallyStateUpdate();
      }
    }, Object.assign(a, { ruleName: e, originalGrammarAction: t });
  }
  invokeRuleCatch(e, t, r) {
    const i = this.RULE_STACK.length === 1, s = t && !this.isBackTracking() && this.recoveryEnabled;
    if (_i(e)) {
      const o = e;
      if (s) {
        const a = this.findReSyncTokenType();
        if (this.isInCurrentRuleReSyncSet(a))
          if (o.resyncedTokens = this.reSyncTo(a), this.outputCst) {
            const u = this.CST_STACK[this.CST_STACK.length - 1];
            return u.recoveredNode = !0, u;
          } else
            return r(e);
        else {
          if (this.outputCst) {
            const u = this.CST_STACK[this.CST_STACK.length - 1];
            u.recoveredNode = !0, o.partialCstResult = u;
          }
          throw o;
        }
      } else {
        if (i)
          return this.moveToTerminatedState(), r(e);
        throw o;
      }
    } else
      throw e;
  }
  // Implementation of parsing DSL
  optionInternal(e, t) {
    const r = this.getKeyForAutomaticLookahead(wc, t);
    return this.optionInternalLogic(e, t, r);
  }
  optionInternalLogic(e, t, r) {
    let i = this.getLaFuncFromCache(r), s;
    if (typeof e != "function") {
      s = e.DEF;
      const o = e.GATE;
      if (o !== void 0) {
        const a = i;
        i = () => o.call(this) && a.call(this);
      }
    } else
      s = e;
    if (i.call(this) === !0)
      return s.call(this);
  }
  atLeastOneInternal(e, t) {
    const r = this.getKeyForAutomaticLookahead(Ls, e);
    return this.atLeastOneInternalLogic(e, t, r);
  }
  atLeastOneInternalLogic(e, t, r) {
    let i = this.getLaFuncFromCache(r), s;
    if (typeof t != "function") {
      s = t.DEF;
      const o = t.GATE;
      if (o !== void 0) {
        const a = i;
        i = () => o.call(this) && a.call(this);
      }
    } else
      s = t;
    if (i.call(this) === !0) {
      let o = this.doSingleRepetition(s);
      for (; i.call(this) === !0 && o === !0; )
        o = this.doSingleRepetition(s);
    } else
      throw this.raiseEarlyExitException(e, ae.REPETITION_MANDATORY, t.ERR_MSG);
    this.attemptInRepetitionRecovery(this.atLeastOneInternal, [e, t], i, Ls, e, Dy);
  }
  atLeastOneSepFirstInternal(e, t) {
    const r = this.getKeyForAutomaticLookahead(Ti, e);
    this.atLeastOneSepFirstInternalLogic(e, t, r);
  }
  atLeastOneSepFirstInternalLogic(e, t, r) {
    const i = t.DEF, s = t.SEP;
    if (this.getLaFuncFromCache(r).call(this) === !0) {
      i.call(this);
      const a = () => this.tokenMatcher(this.LA(1), s);
      for (; this.tokenMatcher(this.LA(1), s) === !0; )
        this.CONSUME(s), i.call(this);
      this.attemptInRepetitionRecovery(this.repetitionSepSecondInternal, [
        e,
        s,
        a,
        i,
        qa
      ], a, Ti, e, qa);
    } else
      throw this.raiseEarlyExitException(e, ae.REPETITION_MANDATORY_WITH_SEPARATOR, t.ERR_MSG);
  }
  manyInternal(e, t) {
    const r = this.getKeyForAutomaticLookahead(Ps, e);
    return this.manyInternalLogic(e, t, r);
  }
  manyInternalLogic(e, t, r) {
    let i = this.getLaFuncFromCache(r), s;
    if (typeof t != "function") {
      s = t.DEF;
      const a = t.GATE;
      if (a !== void 0) {
        const u = i;
        i = () => a.call(this) && u.call(this);
      }
    } else
      s = t;
    let o = !0;
    for (; i.call(this) === !0 && o === !0; )
      o = this.doSingleRepetition(s);
    this.attemptInRepetitionRecovery(
      this.manyInternal,
      [e, t],
      i,
      Ps,
      e,
      Fy,
      // The notStuck parameter is only relevant when "attemptInRepetitionRecovery"
      // is invoked from manyInternal, in the MANY_SEP case and AT_LEAST_ONE[_SEP]
      // An infinite loop cannot occur as:
      // - Either the lookahead is guaranteed to consume something (Single Token Separator)
      // - AT_LEAST_ONE by definition is guaranteed to consume something (or error out).
      o
    );
  }
  manySepFirstInternal(e, t) {
    const r = this.getKeyForAutomaticLookahead(Ss, e);
    this.manySepFirstInternalLogic(e, t, r);
  }
  manySepFirstInternalLogic(e, t, r) {
    const i = t.DEF, s = t.SEP;
    if (this.getLaFuncFromCache(r).call(this) === !0) {
      i.call(this);
      const a = () => this.tokenMatcher(this.LA(1), s);
      for (; this.tokenMatcher(this.LA(1), s) === !0; )
        this.CONSUME(s), i.call(this);
      this.attemptInRepetitionRecovery(this.repetitionSepSecondInternal, [
        e,
        s,
        a,
        i,
        za
      ], a, Ss, e, za);
    }
  }
  repetitionSepSecondInternal(e, t, r, i, s) {
    for (; r(); )
      this.CONSUME(t), i.call(this);
    this.attemptInRepetitionRecovery(this.repetitionSepSecondInternal, [
      e,
      t,
      r,
      i,
      s
    ], r, Ti, e, s);
  }
  doSingleRepetition(e) {
    const t = this.getLexerPosition();
    return e.call(this), this.getLexerPosition() > t;
  }
  orInternal(e, t) {
    const r = this.getKeyForAutomaticLookahead(bc, t), i = V(e) ? e : e.DEF, o = this.getLaFuncFromCache(r).call(this, i);
    if (o !== void 0)
      return i[o].ALT.call(this);
    this.raiseNoAltException(t, e.ERR_MSG);
  }
  ruleFinallyStateUpdate() {
    if (this.RULE_STACK.pop(), this.RULE_OCCURRENCE_STACK.pop(), this.cstFinallyStateUpdate(), this.RULE_STACK.length === 0 && this.isAtEndOfInput() === !1) {
      const e = this.LA(1), t = this.errorMessageProvider.buildNotAllInputParsedMessage({
        firstRedundant: e,
        ruleName: this.getCurrRuleFullName()
      });
      this.SAVE_ERROR(new lT(t, e));
    }
  }
  subruleInternal(e, t, r) {
    let i;
    try {
      const s = r !== void 0 ? r.ARGS : void 0;
      return this.subruleIdx = t, i = e.apply(this, s), this.cstPostNonTerminal(i, r !== void 0 && r.LABEL !== void 0 ? r.LABEL : e.ruleName), i;
    } catch (s) {
      throw this.subruleInternalError(s, r, e.ruleName);
    }
  }
  subruleInternalError(e, t, r) {
    throw _i(e) && e.partialCstResult !== void 0 && (this.cstPostNonTerminal(e.partialCstResult, t !== void 0 && t.LABEL !== void 0 ? t.LABEL : r), delete e.partialCstResult), e;
  }
  consumeInternal(e, t, r) {
    let i;
    try {
      const s = this.LA(1);
      this.tokenMatcher(s, e) === !0 ? (this.consumeToken(), i = s) : this.consumeInternalError(e, s, r);
    } catch (s) {
      i = this.consumeInternalRecovery(e, t, s);
    }
    return this.cstPostTerminal(r !== void 0 && r.LABEL !== void 0 ? r.LABEL : e.name, i), i;
  }
  consumeInternalError(e, t, r) {
    let i;
    const s = this.LA(0);
    throw r !== void 0 && r.ERR_MSG ? i = r.ERR_MSG : i = this.errorMessageProvider.buildMismatchTokenMessage({
      expected: e,
      actual: t,
      previous: s,
      ruleName: this.getCurrRuleFullName()
    }), this.SAVE_ERROR(new Cc(i, t, s));
  }
  consumeInternalRecovery(e, t, r) {
    if (this.recoveryEnabled && // TODO: more robust checking of the exception type. Perhaps Typescript extending expressions?
    r.name === "MismatchedTokenException" && !this.isBackTracking()) {
      const i = this.getFollowsForInRuleRecovery(e, t);
      try {
        return this.tryInRuleRecovery(e, i);
      } catch (s) {
        throw s.name === Ac ? r : s;
      }
    } else
      throw r;
  }
  saveRecogState() {
    const e = this.errors, t = Ne(this.RULE_STACK);
    return {
      errors: e,
      lexerState: this.exportLexerState(),
      RULE_STACK: t,
      CST_STACK: this.CST_STACK
    };
  }
  reloadRecogState(e) {
    this.errors = e.errors, this.importLexerState(e.lexerState), this.RULE_STACK = e.RULE_STACK;
  }
  ruleInvocationStateUpdate(e, t, r) {
    this.RULE_OCCURRENCE_STACK.push(r), this.RULE_STACK.push(e), this.cstInvocationStateUpdate(t);
  }
  isBackTracking() {
    return this.isBackTrackingStack.length !== 0;
  }
  getCurrRuleFullName() {
    const e = this.getLastExplicitRuleShortName();
    return this.shortRuleNameToFull[e];
  }
  shortRuleNameToFullName(e) {
    return this.shortRuleNameToFull[e];
  }
  isAtEndOfInput() {
    return this.tokenMatcher(this.LA(1), vt);
  }
  reset() {
    this.resetLexerState(), this.subruleIdx = 0, this.isBackTrackingStack = [], this.errors = [], this.RULE_STACK = [], this.CST_STACK = [], this.RULE_OCCURRENCE_STACK = [];
  }
}
class LT {
  initErrorHandler(e) {
    this._errors = [], this.errorMessageProvider = S(e, "errorMessageProvider") ? e.errorMessageProvider : Bt.errorMessageProvider;
  }
  SAVE_ERROR(e) {
    if (_i(e))
      return e.context = {
        ruleStack: this.getHumanReadableRuleStack(),
        ruleOccurrenceStack: Ne(this.RULE_OCCURRENCE_STACK)
      }, this._errors.push(e), e;
    throw Error("Trying to save an Error which is not a RecognitionException");
  }
  get errors() {
    return Ne(this._errors);
  }
  set errors(e) {
    this._errors = e;
  }
  // TODO: consider caching the error message computed information
  raiseEarlyExitException(e, t, r) {
    const i = this.getCurrRuleFullName(), s = this.getGAstProductions()[i], a = ho(e, s, t, this.maxLookahead)[0], u = [];
    for (let h = 1; h <= this.maxLookahead; h++)
      u.push(this.LA(h));
    const l = this.errorMessageProvider.buildEarlyExitMessage({
      expectedIterationPaths: a,
      actual: u,
      previous: this.LA(0),
      customUserDescription: r,
      ruleName: i
    });
    throw this.SAVE_ERROR(new hT(l, this.LA(1), this.LA(0)));
  }
  // TODO: consider caching the error message computed information
  raiseNoAltException(e, t) {
    const r = this.getCurrRuleFullName(), i = this.getGAstProductions()[r], s = lo(e, i, this.maxLookahead), o = [];
    for (let l = 1; l <= this.maxLookahead; l++)
      o.push(this.LA(l));
    const a = this.LA(0), u = this.errorMessageProvider.buildNoViableAltMessage({
      expectedPathsPerAlt: s,
      actual: o,
      previous: a,
      customUserDescription: t,
      ruleName: this.getCurrRuleFullName()
    });
    throw this.SAVE_ERROR(new cT(u, this.LA(1), a));
  }
}
class ST {
  initContentAssist() {
  }
  computeContentAssist(e, t) {
    const r = this.gastProductionsCache[e];
    if (Ut(r))
      throw Error(`Rule ->${e}<- does not exist in this grammar.`);
    return uc([r], t, this.tokenMatcher, this.maxLookahead);
  }
  // TODO: should this be a member method or a utility? it does not have any state or usage of 'this'...
  // TODO: should this be more explicitly part of the public API?
  getNextPossibleTokenTypes(e) {
    const t = pt(e.ruleStack), i = this.getGAstProductions()[t];
    return new ky(i, e).startWalking();
  }
}
const es = {
  description: "This Object indicates the Parser is during Recording Phase"
};
Object.freeze(es);
const Ja = !0, eu = Math.pow(2, sn) - 1, vc = U({ name: "RECORDING_PHASE_TOKEN", pattern: $.NA });
Zr([vc]);
const Oc = Qi(
  vc,
  `This IToken indicates the Parser is in Recording Phase
	See: https://chevrotain.io/docs/guide/internals.html#grammar-recording for details`,
  // Using "-1" instead of NaN (as in EOF) because an actual number is less likely to
  // cause errors if the output of LA or CONSUME would be (incorrectly) used during the recording phase.
  -1,
  -1,
  -1,
  -1,
  -1,
  -1
);
Object.freeze(Oc);
const MT = {
  name: `This CSTNode indicates the Parser is in Recording Phase
	See: https://chevrotain.io/docs/guide/internals.html#grammar-recording for details`,
  children: {}
};
class kT {
  initGastRecorder(e) {
    this.recordingProdStack = [], this.RECORDING_PHASE = !1;
  }
  enableRecording() {
    this.RECORDING_PHASE = !0, this.TRACE_INIT("Enable Recording", () => {
      for (let e = 0; e < 10; e++) {
        const t = e > 0 ? e : "";
        this[`CONSUME${t}`] = function(r, i) {
          return this.consumeInternalRecord(r, e, i);
        }, this[`SUBRULE${t}`] = function(r, i) {
          return this.subruleInternalRecord(r, e, i);
        }, this[`OPTION${t}`] = function(r) {
          return this.optionInternalRecord(r, e);
        }, this[`OR${t}`] = function(r) {
          return this.orInternalRecord(r, e);
        }, this[`MANY${t}`] = function(r) {
          this.manyInternalRecord(e, r);
        }, this[`MANY_SEP${t}`] = function(r) {
          this.manySepFirstInternalRecord(e, r);
        }, this[`AT_LEAST_ONE${t}`] = function(r) {
          this.atLeastOneInternalRecord(e, r);
        }, this[`AT_LEAST_ONE_SEP${t}`] = function(r) {
          this.atLeastOneSepFirstInternalRecord(e, r);
        };
      }
      this.consume = function(e, t, r) {
        return this.consumeInternalRecord(t, e, r);
      }, this.subrule = function(e, t, r) {
        return this.subruleInternalRecord(t, e, r);
      }, this.option = function(e, t) {
        return this.optionInternalRecord(t, e);
      }, this.or = function(e, t) {
        return this.orInternalRecord(t, e);
      }, this.many = function(e, t) {
        this.manyInternalRecord(e, t);
      }, this.atLeastOne = function(e, t) {
        this.atLeastOneInternalRecord(e, t);
      }, this.ACTION = this.ACTION_RECORD, this.BACKTRACK = this.BACKTRACK_RECORD, this.LA = this.LA_RECORD;
    });
  }
  disableRecording() {
    this.RECORDING_PHASE = !1, this.TRACE_INIT("Deleting Recording methods", () => {
      const e = this;
      for (let t = 0; t < 10; t++) {
        const r = t > 0 ? t : "";
        delete e[`CONSUME${r}`], delete e[`SUBRULE${r}`], delete e[`OPTION${r}`], delete e[`OR${r}`], delete e[`MANY${r}`], delete e[`MANY_SEP${r}`], delete e[`AT_LEAST_ONE${r}`], delete e[`AT_LEAST_ONE_SEP${r}`];
      }
      delete e.consume, delete e.subrule, delete e.option, delete e.or, delete e.many, delete e.atLeastOne, delete e.ACTION, delete e.BACKTRACK, delete e.LA;
    });
  }
  //   Parser methods are called inside an ACTION?
  //   Maybe try/catch/finally on ACTIONS while disabling the recorders state changes?
  // @ts-expect-error -- noop place holder
  ACTION_RECORD(e) {
  }
  // Executing backtracking logic will break our recording logic assumptions
  BACKTRACK_RECORD(e, t) {
    return () => !0;
  }
  // LA is part of the official API and may be used for custom lookahead logic
  // by end users who may forget to wrap it in ACTION or inside a GATE
  LA_RECORD(e) {
    return Ri;
  }
  topLevelRuleRecord(e, t) {
    try {
      const r = new or({ definition: [], name: e });
      return r.name = e, this.recordingProdStack.push(r), t.call(this), this.recordingProdStack.pop(), r;
    } catch (r) {
      if (r.KNOWN_RECORDER_ERROR !== !0)
        try {
          r.message = r.message + `
	 This error was thrown during the "grammar recording phase" For more info see:
	https://chevrotain.io/docs/guide/internals.html#grammar-recording`;
        } catch {
          throw r;
        }
      throw r;
    }
  }
  // Implementation of parsing DSL
  optionInternalRecord(e, t) {
    return Ar.call(this, We, e, t);
  }
  atLeastOneInternalRecord(e, t) {
    Ar.call(this, Nt, t, e);
  }
  atLeastOneSepFirstInternalRecord(e, t) {
    Ar.call(this, Pt, t, e, Ja);
  }
  manyInternalRecord(e, t) {
    Ar.call(this, ve, t, e);
  }
  manySepFirstInternalRecord(e, t) {
    Ar.call(this, Tt, t, e, Ja);
  }
  orInternalRecord(e, t) {
    return FT.call(this, e, t);
  }
  subruleInternalRecord(e, t, r) {
    if (xi(t), !e || S(e, "ruleName") === !1) {
      const a = new Error(`<SUBRULE${tu(t)}> argument is invalid expecting a Parser method reference but got: <${JSON.stringify(e)}>
 inside top level rule: <${this.recordingProdStack[0].name}>`);
      throw a.KNOWN_RECORDER_ERROR = !0, a;
    }
    const i = Wn(this.recordingProdStack), s = e.ruleName, o = new Xe({
      idx: t,
      nonTerminalName: s,
      label: r?.LABEL,
      // The resolving of the `referencedRule` property will be done once all the Rule's GASTs have been created
      referencedRule: void 0
    });
    return i.definition.push(o), this.outputCst ? MT : es;
  }
  consumeInternalRecord(e, t, r) {
    if (xi(t), !sc(e)) {
      const o = new Error(`<CONSUME${tu(t)}> argument is invalid expecting a TokenType reference but got: <${JSON.stringify(e)}>
 inside top level rule: <${this.recordingProdStack[0].name}>`);
      throw o.KNOWN_RECORDER_ERROR = !0, o;
    }
    const i = Wn(this.recordingProdStack), s = new oe({
      idx: t,
      terminalType: e,
      label: r?.LABEL
    });
    return i.definition.push(s), Oc;
  }
}
function Ar(n, e, t, r = !1) {
  xi(t);
  const i = Wn(this.recordingProdStack), s = $t(e) ? e : e.DEF, o = new n({ definition: [], idx: t });
  return r && (o.separator = e.SEP), S(e, "MAX_LOOKAHEAD") && (o.maxLookahead = e.MAX_LOOKAHEAD), this.recordingProdStack.push(o), s.call(this), i.definition.push(o), this.recordingProdStack.pop(), es;
}
function FT(n, e) {
  xi(e);
  const t = Wn(this.recordingProdStack), r = V(n) === !1, i = r === !1 ? n : n.DEF, s = new Et({
    definition: [],
    idx: e,
    ignoreAmbiguities: r && n.IGNORE_AMBIGUITIES === !0
  });
  S(n, "MAX_LOOKAHEAD") && (s.maxLookahead = n.MAX_LOOKAHEAD);
  const o = Vu(i, (a) => $t(a.GATE));
  return s.hasPredicates = o, t.definition.push(s), F(i, (a) => {
    const u = new Ke({ definition: [] });
    s.definition.push(u), S(a, "IGNORE_AMBIGUITIES") ? u.ignoreAmbiguities = a.IGNORE_AMBIGUITIES : S(a, "GATE") && (u.ignoreAmbiguities = !0), this.recordingProdStack.push(u), a.ALT.call(this), this.recordingProdStack.pop();
  }), es;
}
function tu(n) {
  return n === 0 ? "" : `${n}`;
}
function xi(n) {
  if (n < 0 || n > eu) {
    const e = new Error(
      // The stack trace will contain all the needed details
      `Invalid DSL Method idx value: <${n}>
	Idx value must be a none negative value smaller than ${eu + 1}`
    );
    throw e.KNOWN_RECORDER_ERROR = !0, e;
  }
}
class DT {
  initPerformanceTracer(e) {
    if (S(e, "traceInitPerf")) {
      const t = e.traceInitPerf, r = typeof t == "number";
      this.traceInitMaxIdent = r ? t : 1 / 0, this.traceInitPerf = r ? t > 0 : t;
    } else
      this.traceInitMaxIdent = 0, this.traceInitPerf = Bt.traceInitPerf;
    this.traceInitIndent = -1;
  }
  TRACE_INIT(e, t) {
    if (this.traceInitPerf === !0) {
      this.traceInitIndent++;
      const r = new Array(this.traceInitIndent + 1).join("	");
      this.traceInitIndent < this.traceInitMaxIdent && console.log(`${r}--> <${e}>`);
      const { time: i, value: s } = qu(t), o = i > 10 ? console.warn : console.log;
      return this.traceInitIndent < this.traceInitMaxIdent && o(`${r}<-- <${e}> time: ${i}ms`), this.traceInitIndent--, s;
    } else
      return t();
  }
}
function UT(n, e) {
  e.forEach((t) => {
    const r = t.prototype;
    Object.getOwnPropertyNames(r).forEach((i) => {
      if (i === "constructor")
        return;
      const s = Object.getOwnPropertyDescriptor(r, i);
      s && (s.get || s.set) ? Object.defineProperty(n.prototype, i, s) : n.prototype[i] = t.prototype[i];
    });
  });
}
const Ri = Qi(vt, "", NaN, NaN, NaN, NaN, NaN, NaN);
Object.freeze(Ri);
const Bt = Object.freeze({
  recoveryEnabled: !1,
  maxLookahead: 3,
  dynamicTokensEnabled: !1,
  outputCst: !0,
  errorMessageProvider: ac,
  nodeLocationTracking: "none",
  traceInitPerf: !1,
  skipValidations: !1
}), Ni = Object.freeze({
  recoveryValueFunc: () => {
  },
  resyncEnabled: !0
});
var Be;
(function(n) {
  n[n.INVALID_RULE_NAME = 0] = "INVALID_RULE_NAME", n[n.DUPLICATE_RULE_NAME = 1] = "DUPLICATE_RULE_NAME", n[n.INVALID_RULE_OVERRIDE = 2] = "INVALID_RULE_OVERRIDE", n[n.DUPLICATE_PRODUCTIONS = 3] = "DUPLICATE_PRODUCTIONS", n[n.UNRESOLVED_SUBRULE_REF = 4] = "UNRESOLVED_SUBRULE_REF", n[n.LEFT_RECURSION = 5] = "LEFT_RECURSION", n[n.NONE_LAST_EMPTY_ALT = 6] = "NONE_LAST_EMPTY_ALT", n[n.AMBIGUOUS_ALTS = 7] = "AMBIGUOUS_ALTS", n[n.CONFLICT_TOKENS_RULES_NAMESPACE = 8] = "CONFLICT_TOKENS_RULES_NAMESPACE", n[n.INVALID_TOKEN_NAME = 9] = "INVALID_TOKEN_NAME", n[n.NO_NON_EMPTY_LOOKAHEAD = 10] = "NO_NON_EMPTY_LOOKAHEAD", n[n.AMBIGUOUS_PREFIX_ALTS = 11] = "AMBIGUOUS_PREFIX_ALTS", n[n.TOO_MANY_ALTS = 12] = "TOO_MANY_ALTS", n[n.CUSTOM_LOOKAHEAD_VALIDATION = 13] = "CUSTOM_LOOKAHEAD_VALIDATION";
})(Be || (Be = {}));
function BT(n = void 0) {
  return function() {
    return n;
  };
}
let po = class _c {
  /**
   *  @deprecated use the **instance** method with the same name instead
   */
  static performSelfAnalysis(e) {
    throw Error("The **static** `performSelfAnalysis` method has been deprecated.	\nUse the **instance** method with the same name instead.");
  }
  performSelfAnalysis() {
    this.TRACE_INIT("performSelfAnalysis", () => {
      let e;
      this.selfAnalysisDone = !0;
      const t = this.className;
      this.TRACE_INIT("toFastProps", () => {
        Xu(this);
      }), this.TRACE_INIT("Grammar Recording", () => {
        try {
          this.enableRecording(), F(this.definedRulesNames, (i) => {
            const o = this[i].originalGrammarAction;
            let a;
            this.TRACE_INIT(`${i} Rule`, () => {
              a = this.topLevelRuleRecord(i, o);
            }), this.gastProductionsCache[i] = a;
          });
        } finally {
          this.disableRecording();
        }
      });
      let r = [];
      if (this.TRACE_INIT("Grammar Resolving", () => {
        r = aT({
          rules: Ie(this.gastProductionsCache)
        }), this.definitionErrors = this.definitionErrors.concat(r);
      }), this.TRACE_INIT("Grammar Validations", () => {
        if (te(r) && this.skipValidations === !1) {
          const i = uT({
            rules: Ie(this.gastProductionsCache),
            tokenTypes: Ie(this.tokensMap),
            errMsgProvider: dn,
            grammarName: t
          }), s = Ky({
            lookaheadStrategy: this.lookaheadStrategy,
            rules: Ie(this.gastProductionsCache),
            tokenTypes: Ie(this.tokensMap),
            grammarName: t
          });
          this.definitionErrors = this.definitionErrors.concat(i, s);
        }
      }), te(this.definitionErrors) && (this.recoveryEnabled && this.TRACE_INIT("computeAllProdsFollows", () => {
        const i = Bg(Ie(this.gastProductionsCache));
        this.resyncFollows = i;
      }), this.TRACE_INIT("ComputeLookaheadFunctions", () => {
        var i, s;
        (s = (i = this.lookaheadStrategy).initialize) === null || s === void 0 || s.call(i, {
          rules: Ie(this.gastProductionsCache)
        }), this.preComputeLookaheadFunctions(Ie(this.gastProductionsCache));
      })), !_c.DEFER_DEFINITION_ERRORS_HANDLING && !te(this.definitionErrors))
        throw e = L(this.definitionErrors, (i) => i.message), new Error(`Parser Definition Errors detected:
 ${e.join(`
-------------------------------
`)}`);
    });
  }
  constructor(e, t) {
    this.definitionErrors = [], this.selfAnalysisDone = !1;
    const r = this;
    if (r.initErrorHandler(t), r.initLexerAdapter(), r.initLooksAhead(t), r.initRecognizerEngine(e, t), r.initRecoverable(t), r.initTreeBuilder(t), r.initContentAssist(), r.initGastRecorder(t), r.initPerformanceTracer(t), S(t, "ignoredIssues"))
      throw new Error(`The <ignoredIssues> IParserConfig property has been deprecated.
	Please use the <IGNORE_AMBIGUITIES> flag on the relevant DSL method instead.
	See: https://chevrotain.io/docs/guide/resolving_grammar_errors.html#IGNORING_AMBIGUITIES
	For further details.`);
    this.skipValidations = S(t, "skipValidations") ? t.skipValidations : Bt.skipValidations;
  }
};
po.DEFER_DEFINITION_ERRORS_HANDLING = !1;
UT(po, [
  fT,
  yT,
  xT,
  RT,
  PT,
  NT,
  LT,
  ST,
  kT,
  DT
]);
class $T extends po {
  constructor(e, t = Bt) {
    const r = Ne(t);
    r.outputCst = !0, super(e, r);
  }
}
const ur = U({
  name: "GroupHeaderText",
  pattern: $.NA
}), cr = U({
  name: "PageHeaderText",
  pattern: $.NA
}), lr = U({
  name: "InlineText",
  pattern: $.NA
}), Jr = U({
  name: "LabelContent",
  pattern: $.NA
}), mo = U({
  name: "InputHeader",
  pattern: $.NA
}), hr = U({
  name: "InputValue",
  pattern: $.NA
}), ei = U({
  name: "InputModifiers",
  pattern: $.NA
}), ot = U({
  name: "CheckboxHeader",
  pattern: $.NA
}), on = U({
  name: "RadioButtonHeader",
  pattern: $.NA
}), jt = U({
  name: "RadioButtonValueDescription",
  pattern: $.NA
}), an = U({ name: "Button", pattern: $.NA }), _n = U({ name: "TableCell", pattern: $.NA }), ts = U({ name: "TableCellContinue", pattern: $.NA }), go = U({
  name: "HeaderText",
  pattern: $.NA
}), ti = U({
  name: "PropertiesNameText",
  pattern: $.NA
}), xn = U({
  name: "PropertiesValueText",
  pattern: $.NA
}), dr = U({
  name: "PropertiesValueOptionText",
  pattern: $.NA
}), yo = [
  lr,
  go,
  cr,
  ur,
  ti,
  xn,
  dr,
  Jr,
  mo,
  hr,
  ei,
  ot,
  on,
  an,
  _n,
  ts,
  jt
];
function GT(n) {
  return n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function un(n, e, t, r) {
  return null;
}
const ke = (...n) => yo.filter((e) => !n.includes(e)), Fe = (n, e, ...t) => {
  const r = GT(e);
  return U({
    name: n,
    pattern: new RegExp(r + "[ \\t]*"),
    label: e,
    categories: ke(...t)
  });
}, Un = U({
  name: "CheckboxChecked",
  pattern: /\[[ \t]*\S[ \t]*\][ \t]*/,
  label: "[X]",
  categories: ke(ot)
}), Bn = U({
  name: "CheckboxUnchecked",
  pattern: /\[[ \t]*\][ \t]*/,
  label: "[ ]",
  categories: ke(ot)
}), Dr = U({
  name: "SwitchChecked",
  pattern: /\[[ \t]*\|[ \t]*\S[ \t]*\][ \t]*/,
  label: "[|1]",
  categories: ke(ot)
}), Ur = U({
  name: "SwitchUnchecked",
  pattern: /\[[ \t]*\S[ \t]*\|[ \t]*\][ \t]*/,
  label: "[0|]",
  categories: ke(ot)
}), To = U({
  name: "RadioButtonChecked",
  pattern: /\([ \t]*\S[ \t]*\)[ \t]*/,
  label: "(X)",
  categories: ke(on, jt)
}), Eo = U({
  name: "RadioButtonUnchecked",
  pattern: /\([ \t]*\)[ \t]*/,
  label: "( )",
  categories: ke(on, jt)
}), pn = Fe("Underscore", "_", hr), Cn = U({
  name: "Picture",
  pattern: /@[a-zA-Zа-яА-ЯёЁіїєґІЇЄҐʼ’'0-9]*[ \t]*/,
  label: "@Picture",
  categories: ke(an)
}), Br = U({
  name: "Dots",
  pattern: /\.+[ \t]*/,
  label: ".",
  categories: ke(_n)
}), Co = U({
  name: "ButtonGroup",
  pattern: /\|[ \t]*-[ \t]*\|[ \t]*/,
  label: "|-|",
  categories: ke(an)
}), Kn = Fe(
  "LArrow",
  "<-",
  Jr,
  hr,
  ei,
  ot,
  on,
  jt
), Vn = Fe(
  "RArrow",
  "->",
  Jr,
  hr,
  ei,
  ot,
  on,
  jt
), $r = U({
  name: "LCurly",
  pattern: /\{[ \t]*/,
  label: "{",
  push_mode: "properties_mode",
  categories: ke(
    ur,
    cr,
    Jr,
    hr,
    ei,
    ot,
    an,
    Cn,
    _n,
    ts,
    on,
    jt
  )
}), ns = U({
  name: "RCurly",
  pattern: /}[ \t]*/,
  label: "}",
  pop_mode: !0,
  categories: ke(xn, ti)
});
Fe("LSquare", "[", ot);
Fe("RSquare", "]", ot);
const Ao = Fe("LRound", "(", jt, xn), bo = Fe("RRound", ")", jt, dr), Pi = Fe("Comma", ",", xn, dr), zn = Fe("LAngle", "<"), Gr = Fe("RAngle", ">", an, Cn), wo = Fe("Semicolon", ";", xn, dr), qt = Fe("Colon", ":", mo, _n, on), en = Fe("VBar", "|", an, Cn, _n, ts), Io = Fe("Equals", "=", ti), rs = U({
  name: "Plus",
  pattern: /\+/,
  label: "+",
  categories: ke(ur, cr, lr)
}), is = Fe("Slash", "/", ur, cr, lr), ss = Fe("Ampersand", "&", lr), vo = U({ name: "Tab", pattern: /[ \t]+/ }), ni = U({
  name: "Hash",
  pattern: /#+[ \t]*/,
  label: "#",
  categories: ke(ur, cr, lr)
}), fr = U({
  name: "Dash",
  pattern: /-[ \t]*/,
  label: "-",
  categories: ke(an)
}), $n = U({
  name: "Dashes",
  pattern: /--+[ \t]*/,
  label: "-",
  categories: ke(go, _n)
}), xc = U({
  name: "Text",
  pattern: /[a-zA-Zа-яА-ЯёЁіїєґІЇЄҐʼ’'№!%0-9][a-zA-Zа-яА-ЯёЁіїєґІЇЄҐʼ’'№!%0-9\t ]*/,
  categories: yo
}), Oo = U({
  name: "NewLine",
  pattern: /\n/
  // line_breaks: true,
}), _o = U({
  name: "PropertyLineType",
  pattern: un,
  group: $.SKIPPED,
  line_breaks: !0
}), Gn = U({
  name: "LabelFieldType",
  pattern: un,
  group: $.SKIPPED,
  line_breaks: !0
}), xo = U({
  name: "CheckboxRightFieldType",
  pattern: un,
  group: $.SKIPPED,
  line_breaks: !0
}), Ro = U({
  name: "CheckboxLeftFieldType",
  pattern: un,
  group: $.SKIPPED,
  line_breaks: !0
}), No = U({
  name: "InputFieldType",
  pattern: un,
  group: $.SKIPPED,
  line_breaks: !0
}), Po = U({
  name: "TableType",
  pattern: un,
  group: $.SKIPPED,
  line_breaks: !0
}), Lo = U({
  name: "CommandBarType",
  pattern: un,
  group: $.SKIPPED,
  line_breaks: !0
}), So = U({
  name: "RadioButtonFieldType",
  pattern: un,
  group: $.SKIPPED,
  line_breaks: !0
}), Rc = [
  _o,
  Gn,
  xo,
  Ro,
  No,
  Po,
  Lo,
  So
], Nc = [
  Oo,
  $n,
  pn,
  Dr,
  Ur,
  Un,
  Bn,
  To,
  Eo,
  Co,
  Cn,
  Kn,
  Vn,
  Br,
  fr,
  xc,
  en,
  $r,
  ns,
  Ao,
  bo,
  Pi,
  zn,
  Gr,
  wo,
  qt,
  Io,
  ni,
  ss,
  rs,
  is,
  vo,
  ...yo,
  ...Rc
], HT = [
  Oo,
  $n,
  pn,
  Dr,
  Ur,
  Un,
  Bn,
  Co,
  Cn,
  Kn,
  Vn,
  Br,
  fr,
  xc,
  en,
  $r,
  ns,
  Ao,
  bo,
  Pi,
  zn,
  Gr,
  wo,
  qt,
  Io,
  ni,
  ss,
  rs,
  is,
  vo,
  ti,
  xn,
  dr
], jT = {
  modes: {
    properties_mode: HT,
    default_mode: Nc
  },
  defaultMode: "default_mode"
};
class Mo {
  static format(e, t = "") {
    const r = [];
    let i;
    for (const s of e) {
      this.needSeparator(s, i) && r.push("");
      const o = ce.getFormatter(s).format(s);
      r.push(...o.map((a) => t + a)), i = s;
    }
    return r;
  }
  static needSeparator(e, t) {
    return t ? e instanceof Ue && t instanceof Ue : !1;
  }
}
class WT {
  format(e) {
    const t = [];
    let r = e.properties.get("Заголовок");
    const s = ce.getPropertiesFormatter().format(e, {
      excludeProperties: ["Заголовок"]
    }).join("");
    if (r || s) {
      const o = $n.LABEL.repeat(3);
      r = o + " " + r + " " + o + s, t.push(r);
    }
    return t.push(...Mo.format(e.items)), t.forEach((o, a) => {
      t[a] = js.call(o, "");
    }), t;
  }
}
const Pc = 6048e5, YT = 864e5, KT = 6e4, VT = 36e5, zT = 1e3, nu = Symbol.for("constructDateFrom");
function xe(n, e) {
  return typeof n == "function" ? n(e) : n && typeof n == "object" && nu in n ? n[nu](e) : n instanceof Date ? new n.constructor(e) : new Date(e);
}
function Te(n, e) {
  return xe(e || n, n);
}
function Lc(n, e, t) {
  const r = Te(n, t?.in);
  return isNaN(e) ? xe(t?.in || n, NaN) : (e && r.setDate(r.getDate() + e), r);
}
let qT = {};
function pr() {
  return qT;
}
function tn(n, e) {
  const t = pr(), r = e?.weekStartsOn ?? e?.locale?.options?.weekStartsOn ?? t.weekStartsOn ?? t.locale?.options?.weekStartsOn ?? 0, i = Te(n, e?.in), s = i.getDay(), o = (s < r ? 7 : 0) + s - r;
  return i.setDate(i.getDate() - o), i.setHours(0, 0, 0, 0), i;
}
function qn(n, e) {
  return tn(n, { ...e, weekStartsOn: 1 });
}
function Sc(n, e) {
  const t = Te(n, e?.in), r = t.getFullYear(), i = xe(t, 0);
  i.setFullYear(r + 1, 0, 4), i.setHours(0, 0, 0, 0);
  const s = qn(i), o = xe(t, 0);
  o.setFullYear(r, 0, 4), o.setHours(0, 0, 0, 0);
  const a = qn(o);
  return t.getTime() >= s.getTime() ? r + 1 : t.getTime() >= a.getTime() ? r : r - 1;
}
function Li(n) {
  const e = Te(n), t = new Date(
    Date.UTC(
      e.getFullYear(),
      e.getMonth(),
      e.getDate(),
      e.getHours(),
      e.getMinutes(),
      e.getSeconds(),
      e.getMilliseconds()
    )
  );
  return t.setUTCFullYear(e.getFullYear()), +n - +t;
}
function XT(n, ...e) {
  const t = xe.bind(
    null,
    e.find((r) => typeof r == "object")
  );
  return e.map(t);
}
function ru(n, e) {
  const t = Te(n, e?.in);
  return t.setHours(0, 0, 0, 0), t;
}
function QT(n, e, t) {
  const [r, i] = XT(
    t?.in,
    n,
    e
  ), s = ru(r), o = ru(i), a = +s - Li(s), u = +o - Li(o);
  return Math.round((a - u) / YT);
}
function ZT(n, e) {
  const t = Sc(n, e), r = xe(n, 0);
  return r.setFullYear(t, 0, 4), r.setHours(0, 0, 0, 0), qn(r);
}
function JT(n) {
  return n instanceof Date || typeof n == "object" && Object.prototype.toString.call(n) === "[object Date]";
}
function Mc(n) {
  return !(!JT(n) && typeof n != "number" || isNaN(+Te(n)));
}
function eE(n, e) {
  const t = Te(n, e?.in);
  return t.setFullYear(t.getFullYear(), 0, 1), t.setHours(0, 0, 0, 0), t;
}
const tE = {
  lessThanXSeconds: {
    one: "less than a second",
    other: "less than {{count}} seconds"
  },
  xSeconds: {
    one: "1 second",
    other: "{{count}} seconds"
  },
  halfAMinute: "half a minute",
  lessThanXMinutes: {
    one: "less than a minute",
    other: "less than {{count}} minutes"
  },
  xMinutes: {
    one: "1 minute",
    other: "{{count}} minutes"
  },
  aboutXHours: {
    one: "about 1 hour",
    other: "about {{count}} hours"
  },
  xHours: {
    one: "1 hour",
    other: "{{count}} hours"
  },
  xDays: {
    one: "1 day",
    other: "{{count}} days"
  },
  aboutXWeeks: {
    one: "about 1 week",
    other: "about {{count}} weeks"
  },
  xWeeks: {
    one: "1 week",
    other: "{{count}} weeks"
  },
  aboutXMonths: {
    one: "about 1 month",
    other: "about {{count}} months"
  },
  xMonths: {
    one: "1 month",
    other: "{{count}} months"
  },
  aboutXYears: {
    one: "about 1 year",
    other: "about {{count}} years"
  },
  xYears: {
    one: "1 year",
    other: "{{count}} years"
  },
  overXYears: {
    one: "over 1 year",
    other: "over {{count}} years"
  },
  almostXYears: {
    one: "almost 1 year",
    other: "almost {{count}} years"
  }
}, nE = (n, e, t) => {
  let r;
  const i = tE[n];
  return typeof i == "string" ? r = i : e === 1 ? r = i.one : r = i.other.replace("{{count}}", e.toString()), t?.addSuffix ? t.comparison && t.comparison > 0 ? "in " + r : r + " ago" : r;
};
function Ts(n) {
  return (e = {}) => {
    const t = e.width ? String(e.width) : n.defaultWidth;
    return n.formats[t] || n.formats[n.defaultWidth];
  };
}
const rE = {
  full: "EEEE, MMMM do, y",
  long: "MMMM do, y",
  medium: "MMM d, y",
  short: "MM/dd/yyyy"
}, iE = {
  full: "h:mm:ss a zzzz",
  long: "h:mm:ss a z",
  medium: "h:mm:ss a",
  short: "h:mm a"
}, sE = {
  full: "{{date}} 'at' {{time}}",
  long: "{{date}} 'at' {{time}}",
  medium: "{{date}}, {{time}}",
  short: "{{date}}, {{time}}"
}, oE = {
  date: Ts({
    formats: rE,
    defaultWidth: "full"
  }),
  time: Ts({
    formats: iE,
    defaultWidth: "full"
  }),
  dateTime: Ts({
    formats: sE,
    defaultWidth: "full"
  })
}, aE = {
  lastWeek: "'last' eeee 'at' p",
  yesterday: "'yesterday at' p",
  today: "'today at' p",
  tomorrow: "'tomorrow at' p",
  nextWeek: "eeee 'at' p",
  other: "P"
}, uE = (n, e, t, r) => aE[n];
function br(n) {
  return (e, t) => {
    const r = t?.context ? String(t.context) : "standalone";
    let i;
    if (r === "formatting" && n.formattingValues) {
      const o = n.defaultFormattingWidth || n.defaultWidth, a = t?.width ? String(t.width) : o;
      i = n.formattingValues[a] || n.formattingValues[o];
    } else {
      const o = n.defaultWidth, a = t?.width ? String(t.width) : n.defaultWidth;
      i = n.values[a] || n.values[o];
    }
    const s = n.argumentCallback ? n.argumentCallback(e) : e;
    return i[s];
  };
}
const cE = {
  narrow: ["B", "A"],
  abbreviated: ["BC", "AD"],
  wide: ["Before Christ", "Anno Domini"]
}, lE = {
  narrow: ["1", "2", "3", "4"],
  abbreviated: ["Q1", "Q2", "Q3", "Q4"],
  wide: ["1st quarter", "2nd quarter", "3rd quarter", "4th quarter"]
}, hE = {
  narrow: ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"],
  abbreviated: [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec"
  ],
  wide: [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December"
  ]
}, dE = {
  narrow: ["S", "M", "T", "W", "T", "F", "S"],
  short: ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"],
  abbreviated: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  wide: [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday"
  ]
}, fE = {
  narrow: {
    am: "a",
    pm: "p",
    midnight: "mi",
    noon: "n",
    morning: "morning",
    afternoon: "afternoon",
    evening: "evening",
    night: "night"
  },
  abbreviated: {
    am: "AM",
    pm: "PM",
    midnight: "midnight",
    noon: "noon",
    morning: "morning",
    afternoon: "afternoon",
    evening: "evening",
    night: "night"
  },
  wide: {
    am: "a.m.",
    pm: "p.m.",
    midnight: "midnight",
    noon: "noon",
    morning: "morning",
    afternoon: "afternoon",
    evening: "evening",
    night: "night"
  }
}, pE = {
  narrow: {
    am: "a",
    pm: "p",
    midnight: "mi",
    noon: "n",
    morning: "in the morning",
    afternoon: "in the afternoon",
    evening: "in the evening",
    night: "at night"
  },
  abbreviated: {
    am: "AM",
    pm: "PM",
    midnight: "midnight",
    noon: "noon",
    morning: "in the morning",
    afternoon: "in the afternoon",
    evening: "in the evening",
    night: "at night"
  },
  wide: {
    am: "a.m.",
    pm: "p.m.",
    midnight: "midnight",
    noon: "noon",
    morning: "in the morning",
    afternoon: "in the afternoon",
    evening: "in the evening",
    night: "at night"
  }
}, mE = (n, e) => {
  const t = Number(n), r = t % 100;
  if (r > 20 || r < 10)
    switch (r % 10) {
      case 1:
        return t + "st";
      case 2:
        return t + "nd";
      case 3:
        return t + "rd";
    }
  return t + "th";
}, gE = {
  ordinalNumber: mE,
  era: br({
    values: cE,
    defaultWidth: "wide"
  }),
  quarter: br({
    values: lE,
    defaultWidth: "wide",
    argumentCallback: (n) => n - 1
  }),
  month: br({
    values: hE,
    defaultWidth: "wide"
  }),
  day: br({
    values: dE,
    defaultWidth: "wide"
  }),
  dayPeriod: br({
    values: fE,
    defaultWidth: "wide",
    formattingValues: pE,
    defaultFormattingWidth: "wide"
  })
};
function wr(n) {
  return (e, t = {}) => {
    const r = t.width, i = r && n.matchPatterns[r] || n.matchPatterns[n.defaultMatchWidth], s = e.match(i);
    if (!s)
      return null;
    const o = s[0], a = r && n.parsePatterns[r] || n.parsePatterns[n.defaultParseWidth], u = Array.isArray(a) ? TE(a, (d) => d.test(o)) : (
      // [TODO] -- I challenge you to fix the type
      yE(a, (d) => d.test(o))
    );
    let l;
    l = n.valueCallback ? n.valueCallback(u) : u, l = t.valueCallback ? (
      // [TODO] -- I challenge you to fix the type
      t.valueCallback(l)
    ) : l;
    const h = e.slice(o.length);
    return { value: l, rest: h };
  };
}
function yE(n, e) {
  for (const t in n)
    if (Object.prototype.hasOwnProperty.call(n, t) && e(n[t]))
      return t;
}
function TE(n, e) {
  for (let t = 0; t < n.length; t++)
    if (e(n[t]))
      return t;
}
function EE(n) {
  return (e, t = {}) => {
    const r = e.match(n.matchPattern);
    if (!r) return null;
    const i = r[0], s = e.match(n.parsePattern);
    if (!s) return null;
    let o = n.valueCallback ? n.valueCallback(s[0]) : s[0];
    o = t.valueCallback ? t.valueCallback(o) : o;
    const a = e.slice(i.length);
    return { value: o, rest: a };
  };
}
const CE = /^(\d+)(th|st|nd|rd)?/i, AE = /\d+/i, bE = {
  narrow: /^(b|a)/i,
  abbreviated: /^(b\.?\s?c\.?|b\.?\s?c\.?\s?e\.?|a\.?\s?d\.?|c\.?\s?e\.?)/i,
  wide: /^(before christ|before common era|anno domini|common era)/i
}, wE = {
  any: [/^b/i, /^(a|c)/i]
}, IE = {
  narrow: /^[1234]/i,
  abbreviated: /^q[1234]/i,
  wide: /^[1234](th|st|nd|rd)? quarter/i
}, vE = {
  any: [/1/i, /2/i, /3/i, /4/i]
}, OE = {
  narrow: /^[jfmasond]/i,
  abbreviated: /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i,
  wide: /^(january|february|march|april|may|june|july|august|september|october|november|december)/i
}, _E = {
  narrow: [
    /^j/i,
    /^f/i,
    /^m/i,
    /^a/i,
    /^m/i,
    /^j/i,
    /^j/i,
    /^a/i,
    /^s/i,
    /^o/i,
    /^n/i,
    /^d/i
  ],
  any: [
    /^ja/i,
    /^f/i,
    /^mar/i,
    /^ap/i,
    /^may/i,
    /^jun/i,
    /^jul/i,
    /^au/i,
    /^s/i,
    /^o/i,
    /^n/i,
    /^d/i
  ]
}, xE = {
  narrow: /^[smtwf]/i,
  short: /^(su|mo|tu|we|th|fr|sa)/i,
  abbreviated: /^(sun|mon|tue|wed|thu|fri|sat)/i,
  wide: /^(sunday|monday|tuesday|wednesday|thursday|friday|saturday)/i
}, RE = {
  narrow: [/^s/i, /^m/i, /^t/i, /^w/i, /^t/i, /^f/i, /^s/i],
  any: [/^su/i, /^m/i, /^tu/i, /^w/i, /^th/i, /^f/i, /^sa/i]
}, NE = {
  narrow: /^(a|p|mi|n|(in the|at) (morning|afternoon|evening|night))/i,
  any: /^([ap]\.?\s?m\.?|midnight|noon|(in the|at) (morning|afternoon|evening|night))/i
}, PE = {
  any: {
    am: /^a/i,
    pm: /^p/i,
    midnight: /^mi/i,
    noon: /^no/i,
    morning: /morning/i,
    afternoon: /afternoon/i,
    evening: /evening/i,
    night: /night/i
  }
}, LE = {
  ordinalNumber: EE({
    matchPattern: CE,
    parsePattern: AE,
    valueCallback: (n) => parseInt(n, 10)
  }),
  era: wr({
    matchPatterns: bE,
    defaultMatchWidth: "wide",
    parsePatterns: wE,
    defaultParseWidth: "any"
  }),
  quarter: wr({
    matchPatterns: IE,
    defaultMatchWidth: "wide",
    parsePatterns: vE,
    defaultParseWidth: "any",
    valueCallback: (n) => n + 1
  }),
  month: wr({
    matchPatterns: OE,
    defaultMatchWidth: "wide",
    parsePatterns: _E,
    defaultParseWidth: "any"
  }),
  day: wr({
    matchPatterns: xE,
    defaultMatchWidth: "wide",
    parsePatterns: RE,
    defaultParseWidth: "any"
  }),
  dayPeriod: wr({
    matchPatterns: NE,
    defaultMatchWidth: "any",
    parsePatterns: PE,
    defaultParseWidth: "any"
  })
}, kc = {
  code: "en-US",
  formatDistance: nE,
  formatLong: oE,
  formatRelative: uE,
  localize: gE,
  match: LE,
  options: {
    weekStartsOn: 0,
    firstWeekContainsDate: 1
  }
};
function SE(n, e) {
  const t = Te(n, e?.in);
  return QT(t, eE(t)) + 1;
}
function Fc(n, e) {
  const t = Te(n, e?.in), r = +qn(t) - +ZT(t);
  return Math.round(r / Pc) + 1;
}
function ko(n, e) {
  const t = Te(n, e?.in), r = t.getFullYear(), i = pr(), s = e?.firstWeekContainsDate ?? e?.locale?.options?.firstWeekContainsDate ?? i.firstWeekContainsDate ?? i.locale?.options?.firstWeekContainsDate ?? 1, o = xe(e?.in || n, 0);
  o.setFullYear(r + 1, 0, s), o.setHours(0, 0, 0, 0);
  const a = tn(o, e), u = xe(e?.in || n, 0);
  u.setFullYear(r, 0, s), u.setHours(0, 0, 0, 0);
  const l = tn(u, e);
  return +t >= +a ? r + 1 : +t >= +l ? r : r - 1;
}
function ME(n, e) {
  const t = pr(), r = e?.firstWeekContainsDate ?? e?.locale?.options?.firstWeekContainsDate ?? t.firstWeekContainsDate ?? t.locale?.options?.firstWeekContainsDate ?? 1, i = ko(n, e), s = xe(e?.in || n, 0);
  return s.setFullYear(i, 0, r), s.setHours(0, 0, 0, 0), tn(s, e);
}
function Dc(n, e) {
  const t = Te(n, e?.in), r = +tn(t, e) - +ME(t, e);
  return Math.round(r / Pc) + 1;
}
function Z(n, e) {
  const t = n < 0 ? "-" : "", r = Math.abs(n).toString().padStart(e, "0");
  return t + r;
}
const Vt = {
  // Year
  y(n, e) {
    const t = n.getFullYear(), r = t > 0 ? t : 1 - t;
    return Z(e === "yy" ? r % 100 : r, e.length);
  },
  // Month
  M(n, e) {
    const t = n.getMonth();
    return e === "M" ? String(t + 1) : Z(t + 1, 2);
  },
  // Day of the month
  d(n, e) {
    return Z(n.getDate(), e.length);
  },
  // AM or PM
  a(n, e) {
    const t = n.getHours() / 12 >= 1 ? "pm" : "am";
    switch (e) {
      case "a":
      case "aa":
        return t.toUpperCase();
      case "aaa":
        return t;
      case "aaaaa":
        return t[0];
      case "aaaa":
      default:
        return t === "am" ? "a.m." : "p.m.";
    }
  },
  // Hour [1-12]
  h(n, e) {
    return Z(n.getHours() % 12 || 12, e.length);
  },
  // Hour [0-23]
  H(n, e) {
    return Z(n.getHours(), e.length);
  },
  // Minute
  m(n, e) {
    return Z(n.getMinutes(), e.length);
  },
  // Second
  s(n, e) {
    return Z(n.getSeconds(), e.length);
  },
  // Fraction of second
  S(n, e) {
    const t = e.length, r = n.getMilliseconds(), i = Math.trunc(
      r * Math.pow(10, t - 3)
    );
    return Z(i, e.length);
  }
}, Mn = {
  midnight: "midnight",
  noon: "noon",
  morning: "morning",
  afternoon: "afternoon",
  evening: "evening",
  night: "night"
}, iu = {
  // Era
  G: function(n, e, t) {
    const r = n.getFullYear() > 0 ? 1 : 0;
    switch (e) {
      // AD, BC
      case "G":
      case "GG":
      case "GGG":
        return t.era(r, { width: "abbreviated" });
      // A, B
      case "GGGGG":
        return t.era(r, { width: "narrow" });
      // Anno Domini, Before Christ
      case "GGGG":
      default:
        return t.era(r, { width: "wide" });
    }
  },
  // Year
  y: function(n, e, t) {
    if (e === "yo") {
      const r = n.getFullYear(), i = r > 0 ? r : 1 - r;
      return t.ordinalNumber(i, { unit: "year" });
    }
    return Vt.y(n, e);
  },
  // Local week-numbering year
  Y: function(n, e, t, r) {
    const i = ko(n, r), s = i > 0 ? i : 1 - i;
    if (e === "YY") {
      const o = s % 100;
      return Z(o, 2);
    }
    return e === "Yo" ? t.ordinalNumber(s, { unit: "year" }) : Z(s, e.length);
  },
  // ISO week-numbering year
  R: function(n, e) {
    const t = Sc(n);
    return Z(t, e.length);
  },
  // Extended year. This is a single number designating the year of this calendar system.
  // The main difference between `y` and `u` localizers are B.C. years:
  // | Year | `y` | `u` |
  // |------|-----|-----|
  // | AC 1 |   1 |   1 |
  // | BC 1 |   1 |   0 |
  // | BC 2 |   2 |  -1 |
  // Also `yy` always returns the last two digits of a year,
  // while `uu` pads single digit years to 2 characters and returns other years unchanged.
  u: function(n, e) {
    const t = n.getFullYear();
    return Z(t, e.length);
  },
  // Quarter
  Q: function(n, e, t) {
    const r = Math.ceil((n.getMonth() + 1) / 3);
    switch (e) {
      // 1, 2, 3, 4
      case "Q":
        return String(r);
      // 01, 02, 03, 04
      case "QQ":
        return Z(r, 2);
      // 1st, 2nd, 3rd, 4th
      case "Qo":
        return t.ordinalNumber(r, { unit: "quarter" });
      // Q1, Q2, Q3, Q4
      case "QQQ":
        return t.quarter(r, {
          width: "abbreviated",
          context: "formatting"
        });
      // 1, 2, 3, 4 (narrow quarter; could be not numerical)
      case "QQQQQ":
        return t.quarter(r, {
          width: "narrow",
          context: "formatting"
        });
      // 1st quarter, 2nd quarter, ...
      case "QQQQ":
      default:
        return t.quarter(r, {
          width: "wide",
          context: "formatting"
        });
    }
  },
  // Stand-alone quarter
  q: function(n, e, t) {
    const r = Math.ceil((n.getMonth() + 1) / 3);
    switch (e) {
      // 1, 2, 3, 4
      case "q":
        return String(r);
      // 01, 02, 03, 04
      case "qq":
        return Z(r, 2);
      // 1st, 2nd, 3rd, 4th
      case "qo":
        return t.ordinalNumber(r, { unit: "quarter" });
      // Q1, Q2, Q3, Q4
      case "qqq":
        return t.quarter(r, {
          width: "abbreviated",
          context: "standalone"
        });
      // 1, 2, 3, 4 (narrow quarter; could be not numerical)
      case "qqqqq":
        return t.quarter(r, {
          width: "narrow",
          context: "standalone"
        });
      // 1st quarter, 2nd quarter, ...
      case "qqqq":
      default:
        return t.quarter(r, {
          width: "wide",
          context: "standalone"
        });
    }
  },
  // Month
  M: function(n, e, t) {
    const r = n.getMonth();
    switch (e) {
      case "M":
      case "MM":
        return Vt.M(n, e);
      // 1st, 2nd, ..., 12th
      case "Mo":
        return t.ordinalNumber(r + 1, { unit: "month" });
      // Jan, Feb, ..., Dec
      case "MMM":
        return t.month(r, {
          width: "abbreviated",
          context: "formatting"
        });
      // J, F, ..., D
      case "MMMMM":
        return t.month(r, {
          width: "narrow",
          context: "formatting"
        });
      // January, February, ..., December
      case "MMMM":
      default:
        return t.month(r, { width: "wide", context: "formatting" });
    }
  },
  // Stand-alone month
  L: function(n, e, t) {
    const r = n.getMonth();
    switch (e) {
      // 1, 2, ..., 12
      case "L":
        return String(r + 1);
      // 01, 02, ..., 12
      case "LL":
        return Z(r + 1, 2);
      // 1st, 2nd, ..., 12th
      case "Lo":
        return t.ordinalNumber(r + 1, { unit: "month" });
      // Jan, Feb, ..., Dec
      case "LLL":
        return t.month(r, {
          width: "abbreviated",
          context: "standalone"
        });
      // J, F, ..., D
      case "LLLLL":
        return t.month(r, {
          width: "narrow",
          context: "standalone"
        });
      // January, February, ..., December
      case "LLLL":
      default:
        return t.month(r, { width: "wide", context: "standalone" });
    }
  },
  // Local week of year
  w: function(n, e, t, r) {
    const i = Dc(n, r);
    return e === "wo" ? t.ordinalNumber(i, { unit: "week" }) : Z(i, e.length);
  },
  // ISO week of year
  I: function(n, e, t) {
    const r = Fc(n);
    return e === "Io" ? t.ordinalNumber(r, { unit: "week" }) : Z(r, e.length);
  },
  // Day of the month
  d: function(n, e, t) {
    return e === "do" ? t.ordinalNumber(n.getDate(), { unit: "date" }) : Vt.d(n, e);
  },
  // Day of year
  D: function(n, e, t) {
    const r = SE(n);
    return e === "Do" ? t.ordinalNumber(r, { unit: "dayOfYear" }) : Z(r, e.length);
  },
  // Day of week
  E: function(n, e, t) {
    const r = n.getDay();
    switch (e) {
      // Tue
      case "E":
      case "EE":
      case "EEE":
        return t.day(r, {
          width: "abbreviated",
          context: "formatting"
        });
      // T
      case "EEEEE":
        return t.day(r, {
          width: "narrow",
          context: "formatting"
        });
      // Tu
      case "EEEEEE":
        return t.day(r, {
          width: "short",
          context: "formatting"
        });
      // Tuesday
      case "EEEE":
      default:
        return t.day(r, {
          width: "wide",
          context: "formatting"
        });
    }
  },
  // Local day of week
  e: function(n, e, t, r) {
    const i = n.getDay(), s = (i - r.weekStartsOn + 8) % 7 || 7;
    switch (e) {
      // Numerical value (Nth day of week with current locale or weekStartsOn)
      case "e":
        return String(s);
      // Padded numerical value
      case "ee":
        return Z(s, 2);
      // 1st, 2nd, ..., 7th
      case "eo":
        return t.ordinalNumber(s, { unit: "day" });
      case "eee":
        return t.day(i, {
          width: "abbreviated",
          context: "formatting"
        });
      // T
      case "eeeee":
        return t.day(i, {
          width: "narrow",
          context: "formatting"
        });
      // Tu
      case "eeeeee":
        return t.day(i, {
          width: "short",
          context: "formatting"
        });
      // Tuesday
      case "eeee":
      default:
        return t.day(i, {
          width: "wide",
          context: "formatting"
        });
    }
  },
  // Stand-alone local day of week
  c: function(n, e, t, r) {
    const i = n.getDay(), s = (i - r.weekStartsOn + 8) % 7 || 7;
    switch (e) {
      // Numerical value (same as in `e`)
      case "c":
        return String(s);
      // Padded numerical value
      case "cc":
        return Z(s, e.length);
      // 1st, 2nd, ..., 7th
      case "co":
        return t.ordinalNumber(s, { unit: "day" });
      case "ccc":
        return t.day(i, {
          width: "abbreviated",
          context: "standalone"
        });
      // T
      case "ccccc":
        return t.day(i, {
          width: "narrow",
          context: "standalone"
        });
      // Tu
      case "cccccc":
        return t.day(i, {
          width: "short",
          context: "standalone"
        });
      // Tuesday
      case "cccc":
      default:
        return t.day(i, {
          width: "wide",
          context: "standalone"
        });
    }
  },
  // ISO day of week
  i: function(n, e, t) {
    const r = n.getDay(), i = r === 0 ? 7 : r;
    switch (e) {
      // 2
      case "i":
        return String(i);
      // 02
      case "ii":
        return Z(i, e.length);
      // 2nd
      case "io":
        return t.ordinalNumber(i, { unit: "day" });
      // Tue
      case "iii":
        return t.day(r, {
          width: "abbreviated",
          context: "formatting"
        });
      // T
      case "iiiii":
        return t.day(r, {
          width: "narrow",
          context: "formatting"
        });
      // Tu
      case "iiiiii":
        return t.day(r, {
          width: "short",
          context: "formatting"
        });
      // Tuesday
      case "iiii":
      default:
        return t.day(r, {
          width: "wide",
          context: "formatting"
        });
    }
  },
  // AM or PM
  a: function(n, e, t) {
    const i = n.getHours() / 12 >= 1 ? "pm" : "am";
    switch (e) {
      case "a":
      case "aa":
        return t.dayPeriod(i, {
          width: "abbreviated",
          context: "formatting"
        });
      case "aaa":
        return t.dayPeriod(i, {
          width: "abbreviated",
          context: "formatting"
        }).toLowerCase();
      case "aaaaa":
        return t.dayPeriod(i, {
          width: "narrow",
          context: "formatting"
        });
      case "aaaa":
      default:
        return t.dayPeriod(i, {
          width: "wide",
          context: "formatting"
        });
    }
  },
  // AM, PM, midnight, noon
  b: function(n, e, t) {
    const r = n.getHours();
    let i;
    switch (r === 12 ? i = Mn.noon : r === 0 ? i = Mn.midnight : i = r / 12 >= 1 ? "pm" : "am", e) {
      case "b":
      case "bb":
        return t.dayPeriod(i, {
          width: "abbreviated",
          context: "formatting"
        });
      case "bbb":
        return t.dayPeriod(i, {
          width: "abbreviated",
          context: "formatting"
        }).toLowerCase();
      case "bbbbb":
        return t.dayPeriod(i, {
          width: "narrow",
          context: "formatting"
        });
      case "bbbb":
      default:
        return t.dayPeriod(i, {
          width: "wide",
          context: "formatting"
        });
    }
  },
  // in the morning, in the afternoon, in the evening, at night
  B: function(n, e, t) {
    const r = n.getHours();
    let i;
    switch (r >= 17 ? i = Mn.evening : r >= 12 ? i = Mn.afternoon : r >= 4 ? i = Mn.morning : i = Mn.night, e) {
      case "B":
      case "BB":
      case "BBB":
        return t.dayPeriod(i, {
          width: "abbreviated",
          context: "formatting"
        });
      case "BBBBB":
        return t.dayPeriod(i, {
          width: "narrow",
          context: "formatting"
        });
      case "BBBB":
      default:
        return t.dayPeriod(i, {
          width: "wide",
          context: "formatting"
        });
    }
  },
  // Hour [1-12]
  h: function(n, e, t) {
    if (e === "ho") {
      let r = n.getHours() % 12;
      return r === 0 && (r = 12), t.ordinalNumber(r, { unit: "hour" });
    }
    return Vt.h(n, e);
  },
  // Hour [0-23]
  H: function(n, e, t) {
    return e === "Ho" ? t.ordinalNumber(n.getHours(), { unit: "hour" }) : Vt.H(n, e);
  },
  // Hour [0-11]
  K: function(n, e, t) {
    const r = n.getHours() % 12;
    return e === "Ko" ? t.ordinalNumber(r, { unit: "hour" }) : Z(r, e.length);
  },
  // Hour [1-24]
  k: function(n, e, t) {
    let r = n.getHours();
    return r === 0 && (r = 24), e === "ko" ? t.ordinalNumber(r, { unit: "hour" }) : Z(r, e.length);
  },
  // Minute
  m: function(n, e, t) {
    return e === "mo" ? t.ordinalNumber(n.getMinutes(), { unit: "minute" }) : Vt.m(n, e);
  },
  // Second
  s: function(n, e, t) {
    return e === "so" ? t.ordinalNumber(n.getSeconds(), { unit: "second" }) : Vt.s(n, e);
  },
  // Fraction of second
  S: function(n, e) {
    return Vt.S(n, e);
  },
  // Timezone (ISO-8601. If offset is 0, output is always `'Z'`)
  X: function(n, e, t) {
    const r = n.getTimezoneOffset();
    if (r === 0)
      return "Z";
    switch (e) {
      // Hours and optional minutes
      case "X":
        return ou(r);
      // Hours, minutes and optional seconds without `:` delimiter
      // Note: neither ISO-8601 nor JavaScript supports seconds in timezone offsets
      // so this token always has the same output as `XX`
      case "XXXX":
      case "XX":
        return ln(r);
      // Hours, minutes and optional seconds with `:` delimiter
      // Note: neither ISO-8601 nor JavaScript supports seconds in timezone offsets
      // so this token always has the same output as `XXX`
      case "XXXXX":
      case "XXX":
      // Hours and minutes with `:` delimiter
      default:
        return ln(r, ":");
    }
  },
  // Timezone (ISO-8601. If offset is 0, output is `'+00:00'` or equivalent)
  x: function(n, e, t) {
    const r = n.getTimezoneOffset();
    switch (e) {
      // Hours and optional minutes
      case "x":
        return ou(r);
      // Hours, minutes and optional seconds without `:` delimiter
      // Note: neither ISO-8601 nor JavaScript supports seconds in timezone offsets
      // so this token always has the same output as `xx`
      case "xxxx":
      case "xx":
        return ln(r);
      // Hours, minutes and optional seconds with `:` delimiter
      // Note: neither ISO-8601 nor JavaScript supports seconds in timezone offsets
      // so this token always has the same output as `xxx`
      case "xxxxx":
      case "xxx":
      // Hours and minutes with `:` delimiter
      default:
        return ln(r, ":");
    }
  },
  // Timezone (GMT)
  O: function(n, e, t) {
    const r = n.getTimezoneOffset();
    switch (e) {
      // Short
      case "O":
      case "OO":
      case "OOO":
        return "GMT" + su(r, ":");
      // Long
      case "OOOO":
      default:
        return "GMT" + ln(r, ":");
    }
  },
  // Timezone (specific non-location)
  z: function(n, e, t) {
    const r = n.getTimezoneOffset();
    switch (e) {
      // Short
      case "z":
      case "zz":
      case "zzz":
        return "GMT" + su(r, ":");
      // Long
      case "zzzz":
      default:
        return "GMT" + ln(r, ":");
    }
  },
  // Seconds timestamp
  t: function(n, e, t) {
    const r = Math.trunc(+n / 1e3);
    return Z(r, e.length);
  },
  // Milliseconds timestamp
  T: function(n, e, t) {
    return Z(+n, e.length);
  }
};
function su(n, e = "") {
  const t = n > 0 ? "-" : "+", r = Math.abs(n), i = Math.trunc(r / 60), s = r % 60;
  return s === 0 ? t + String(i) : t + String(i) + e + Z(s, 2);
}
function ou(n, e) {
  return n % 60 === 0 ? (n > 0 ? "-" : "+") + Z(Math.abs(n) / 60, 2) : ln(n, e);
}
function ln(n, e = "") {
  const t = n > 0 ? "-" : "+", r = Math.abs(n), i = Z(Math.trunc(r / 60), 2), s = Z(r % 60, 2);
  return t + i + e + s;
}
const au = (n, e) => {
  switch (n) {
    case "P":
      return e.date({ width: "short" });
    case "PP":
      return e.date({ width: "medium" });
    case "PPP":
      return e.date({ width: "long" });
    case "PPPP":
    default:
      return e.date({ width: "full" });
  }
}, Uc = (n, e) => {
  switch (n) {
    case "p":
      return e.time({ width: "short" });
    case "pp":
      return e.time({ width: "medium" });
    case "ppp":
      return e.time({ width: "long" });
    case "pppp":
    default:
      return e.time({ width: "full" });
  }
}, kE = (n, e) => {
  const t = n.match(/(P+)(p+)?/) || [], r = t[1], i = t[2];
  if (!i)
    return au(n, e);
  let s;
  switch (r) {
    case "P":
      s = e.dateTime({ width: "short" });
      break;
    case "PP":
      s = e.dateTime({ width: "medium" });
      break;
    case "PPP":
      s = e.dateTime({ width: "long" });
      break;
    case "PPPP":
    default:
      s = e.dateTime({ width: "full" });
      break;
  }
  return s.replace("{{date}}", au(r, e)).replace("{{time}}", Uc(i, e));
}, ks = {
  p: Uc,
  P: kE
}, FE = /^D+$/, DE = /^Y+$/, UE = ["D", "DD", "YY", "YYYY"];
function Bc(n) {
  return FE.test(n);
}
function $c(n) {
  return DE.test(n);
}
function Fs(n, e, t) {
  const r = BE(n, e, t);
  if (console.warn(r), UE.includes(n)) throw new RangeError(r);
}
function BE(n, e, t) {
  const r = n[0] === "Y" ? "years" : "days of the month";
  return `Use \`${n.toLowerCase()}\` instead of \`${n}\` (in \`${e}\`) for formatting ${r} to the input \`${t}\`; see: https://github.com/date-fns/date-fns/blob/master/docs/unicodeTokens.md`;
}
const $E = /[yYQqMLwIdDecihHKkms]o|(\w)\1*|''|'(''|[^'])+('|$)|./g, GE = /P+p+|P+|p+|''|'(''|[^'])+('|$)|./g, HE = /^'([^]*?)'?$/, jE = /''/g, WE = /[a-zA-Z]/;
function Es(n, e, t) {
  const r = pr(), i = r.locale ?? kc, s = r.firstWeekContainsDate ?? r.locale?.options?.firstWeekContainsDate ?? 1, o = r.weekStartsOn ?? r.locale?.options?.weekStartsOn ?? 0, a = Te(n, t?.in);
  if (!Mc(a))
    throw new RangeError("Invalid time value");
  let u = e.match(GE).map((h) => {
    const d = h[0];
    if (d === "p" || d === "P") {
      const f = ks[d];
      return f(h, i.formatLong);
    }
    return h;
  }).join("").match($E).map((h) => {
    if (h === "''")
      return { isToken: !1, value: "'" };
    const d = h[0];
    if (d === "'")
      return { isToken: !1, value: YE(h) };
    if (iu[d])
      return { isToken: !0, value: h };
    if (d.match(WE))
      throw new RangeError(
        "Format string contains an unescaped latin alphabet character `" + d + "`"
      );
    return { isToken: !1, value: h };
  });
  i.localize.preprocessor && (u = i.localize.preprocessor(a, u));
  const l = {
    firstWeekContainsDate: s,
    weekStartsOn: o,
    locale: i
  };
  return u.map((h) => {
    if (!h.isToken) return h.value;
    const d = h.value;
    ($c(d) || Bc(d)) && Fs(d, e, String(n));
    const f = iu[d[0]];
    return f(a, d, i.localize, l);
  }).join("");
}
function YE(n) {
  const e = n.match(HE);
  return e ? e[1].replace(jE, "'") : n;
}
function KE() {
  return Object.assign({}, pr());
}
function VE(n, e) {
  const t = Te(n, e?.in).getDay();
  return t === 0 ? 7 : t;
}
function zE(n, e) {
  const t = qE(e) ? new e(0) : xe(e, 0);
  return t.setFullYear(n.getFullYear(), n.getMonth(), n.getDate()), t.setHours(
    n.getHours(),
    n.getMinutes(),
    n.getSeconds(),
    n.getMilliseconds()
  ), t;
}
function qE(n) {
  return typeof n == "function" && n.prototype?.constructor === n;
}
const XE = 10;
class Gc {
  constructor() {
    c(this, "subPriority", 0);
  }
  validate(e, t) {
    return !0;
  }
}
class QE extends Gc {
  constructor(e, t, r, i, s) {
    super(), this.value = e, this.validateValue = t, this.setValue = r, this.priority = i, s && (this.subPriority = s);
  }
  validate(e, t) {
    return this.validateValue(e, this.value, t);
  }
  set(e, t, r) {
    return this.setValue(e, t, this.value, r);
  }
}
class ZE extends Gc {
  constructor(t, r) {
    super();
    c(this, "priority", XE);
    c(this, "subPriority", -1);
    this.context = t || ((i) => xe(r, i));
  }
  set(t, r) {
    return r.timestampIsSet ? t : xe(t, zE(t, this.context));
  }
}
let X = class {
  run(e, t, r, i) {
    const s = this.parse(e, t, r, i);
    return s ? {
      setter: new QE(
        s.value,
        this.validate,
        this.set,
        this.priority,
        this.subPriority
      ),
      rest: s.rest
    } : null;
  }
  validate(e, t, r) {
    return !0;
  }
};
class JE extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 140);
    c(this, "incompatibleTokens", ["R", "u", "t", "T"]);
  }
  parse(t, r, i) {
    switch (r) {
      // AD, BC
      case "G":
      case "GG":
      case "GGG":
        return i.era(t, { width: "abbreviated" }) || i.era(t, { width: "narrow" });
      // A, B
      case "GGGGG":
        return i.era(t, { width: "narrow" });
      // Anno Domini, Before Christ
      case "GGGG":
      default:
        return i.era(t, { width: "wide" }) || i.era(t, { width: "abbreviated" }) || i.era(t, { width: "narrow" });
    }
  }
  set(t, r, i) {
    return r.era = i, t.setFullYear(i, 0, 1), t.setHours(0, 0, 0, 0), t;
  }
}
const pe = {
  month: /^(1[0-2]|0?\d)/,
  // 0 to 12
  date: /^(3[0-1]|[0-2]?\d)/,
  // 0 to 31
  dayOfYear: /^(36[0-6]|3[0-5]\d|[0-2]?\d?\d)/,
  // 0 to 366
  week: /^(5[0-3]|[0-4]?\d)/,
  // 0 to 53
  hour23h: /^(2[0-3]|[0-1]?\d)/,
  // 0 to 23
  hour24h: /^(2[0-4]|[0-1]?\d)/,
  // 0 to 24
  hour11h: /^(1[0-1]|0?\d)/,
  // 0 to 11
  hour12h: /^(1[0-2]|0?\d)/,
  // 0 to 12
  minute: /^[0-5]?\d/,
  // 0 to 59
  second: /^[0-5]?\d/,
  // 0 to 59
  singleDigit: /^\d/,
  // 0 to 9
  twoDigits: /^\d{1,2}/,
  // 0 to 99
  threeDigits: /^\d{1,3}/,
  // 0 to 999
  fourDigits: /^\d{1,4}/,
  // 0 to 9999
  anyDigitsSigned: /^-?\d+/,
  singleDigitSigned: /^-?\d/,
  // 0 to 9, -0 to -9
  twoDigitsSigned: /^-?\d{1,2}/,
  // 0 to 99, -0 to -99
  threeDigitsSigned: /^-?\d{1,3}/,
  // 0 to 999, -0 to -999
  fourDigitsSigned: /^-?\d{1,4}/
  // 0 to 9999, -0 to -9999
}, bt = {
  basicOptionalMinutes: /^([+-])(\d{2})(\d{2})?|Z/,
  basic: /^([+-])(\d{2})(\d{2})|Z/,
  basicOptionalSeconds: /^([+-])(\d{2})(\d{2})((\d{2}))?|Z/,
  extended: /^([+-])(\d{2}):(\d{2})|Z/,
  extendedOptionalSeconds: /^([+-])(\d{2}):(\d{2})(:(\d{2}))?|Z/
};
function me(n, e) {
  return n && {
    value: e(n.value),
    rest: n.rest
  };
}
function se(n, e) {
  const t = e.match(n);
  return t ? {
    value: parseInt(t[0], 10),
    rest: e.slice(t[0].length)
  } : null;
}
function wt(n, e) {
  const t = e.match(n);
  if (!t)
    return null;
  if (t[0] === "Z")
    return {
      value: 0,
      rest: e.slice(1)
    };
  const r = t[1] === "+" ? 1 : -1, i = t[2] ? parseInt(t[2], 10) : 0, s = t[3] ? parseInt(t[3], 10) : 0, o = t[5] ? parseInt(t[5], 10) : 0;
  return {
    value: r * (i * VT + s * KT + o * zT),
    rest: e.slice(t[0].length)
  };
}
function Hc(n) {
  return se(pe.anyDigitsSigned, n);
}
function le(n, e) {
  switch (n) {
    case 1:
      return se(pe.singleDigit, e);
    case 2:
      return se(pe.twoDigits, e);
    case 3:
      return se(pe.threeDigits, e);
    case 4:
      return se(pe.fourDigits, e);
    default:
      return se(new RegExp("^\\d{1," + n + "}"), e);
  }
}
function Si(n, e) {
  switch (n) {
    case 1:
      return se(pe.singleDigitSigned, e);
    case 2:
      return se(pe.twoDigitsSigned, e);
    case 3:
      return se(pe.threeDigitsSigned, e);
    case 4:
      return se(pe.fourDigitsSigned, e);
    default:
      return se(new RegExp("^-?\\d{1," + n + "}"), e);
  }
}
function Fo(n) {
  switch (n) {
    case "morning":
      return 4;
    case "evening":
      return 17;
    case "pm":
    case "noon":
    case "afternoon":
      return 12;
    case "am":
    case "midnight":
    case "night":
    default:
      return 0;
  }
}
function jc(n, e) {
  const t = e > 0, r = t ? e : 1 - e;
  let i;
  if (r <= 50)
    i = n || 100;
  else {
    const s = r + 50, o = Math.trunc(s / 100) * 100, a = n >= s % 100;
    i = n + o - (a ? 100 : 0);
  }
  return t ? i : 1 - i;
}
function Wc(n) {
  return n % 400 === 0 || n % 4 === 0 && n % 100 !== 0;
}
class eC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 130);
    c(this, "incompatibleTokens", ["Y", "R", "u", "w", "I", "i", "e", "c", "t", "T"]);
  }
  parse(t, r, i) {
    const s = (o) => ({
      year: o,
      isTwoDigitYear: r === "yy"
    });
    switch (r) {
      case "y":
        return me(le(4, t), s);
      case "yo":
        return me(
          i.ordinalNumber(t, {
            unit: "year"
          }),
          s
        );
      default:
        return me(le(r.length, t), s);
    }
  }
  validate(t, r) {
    return r.isTwoDigitYear || r.year > 0;
  }
  set(t, r, i) {
    const s = t.getFullYear();
    if (i.isTwoDigitYear) {
      const a = jc(
        i.year,
        s
      );
      return t.setFullYear(a, 0, 1), t.setHours(0, 0, 0, 0), t;
    }
    const o = !("era" in r) || r.era === 1 ? i.year : 1 - i.year;
    return t.setFullYear(o, 0, 1), t.setHours(0, 0, 0, 0), t;
  }
}
class tC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 130);
    c(this, "incompatibleTokens", [
      "y",
      "R",
      "u",
      "Q",
      "q",
      "M",
      "L",
      "I",
      "d",
      "D",
      "i",
      "t",
      "T"
    ]);
  }
  parse(t, r, i) {
    const s = (o) => ({
      year: o,
      isTwoDigitYear: r === "YY"
    });
    switch (r) {
      case "Y":
        return me(le(4, t), s);
      case "Yo":
        return me(
          i.ordinalNumber(t, {
            unit: "year"
          }),
          s
        );
      default:
        return me(le(r.length, t), s);
    }
  }
  validate(t, r) {
    return r.isTwoDigitYear || r.year > 0;
  }
  set(t, r, i, s) {
    const o = ko(t, s);
    if (i.isTwoDigitYear) {
      const u = jc(
        i.year,
        o
      );
      return t.setFullYear(
        u,
        0,
        s.firstWeekContainsDate
      ), t.setHours(0, 0, 0, 0), tn(t, s);
    }
    const a = !("era" in r) || r.era === 1 ? i.year : 1 - i.year;
    return t.setFullYear(a, 0, s.firstWeekContainsDate), t.setHours(0, 0, 0, 0), tn(t, s);
  }
}
class nC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 130);
    c(this, "incompatibleTokens", [
      "G",
      "y",
      "Y",
      "u",
      "Q",
      "q",
      "M",
      "L",
      "w",
      "d",
      "D",
      "e",
      "c",
      "t",
      "T"
    ]);
  }
  parse(t, r) {
    return Si(r === "R" ? 4 : r.length, t);
  }
  set(t, r, i) {
    const s = xe(t, 0);
    return s.setFullYear(i, 0, 4), s.setHours(0, 0, 0, 0), qn(s);
  }
}
class rC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 130);
    c(this, "incompatibleTokens", ["G", "y", "Y", "R", "w", "I", "i", "e", "c", "t", "T"]);
  }
  parse(t, r) {
    return Si(r === "u" ? 4 : r.length, t);
  }
  set(t, r, i) {
    return t.setFullYear(i, 0, 1), t.setHours(0, 0, 0, 0), t;
  }
}
class iC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 120);
    c(this, "incompatibleTokens", [
      "Y",
      "R",
      "q",
      "M",
      "L",
      "w",
      "I",
      "d",
      "D",
      "i",
      "e",
      "c",
      "t",
      "T"
    ]);
  }
  parse(t, r, i) {
    switch (r) {
      // 1, 2, 3, 4
      case "Q":
      case "QQ":
        return le(r.length, t);
      // 1st, 2nd, 3rd, 4th
      case "Qo":
        return i.ordinalNumber(t, { unit: "quarter" });
      // Q1, Q2, Q3, Q4
      case "QQQ":
        return i.quarter(t, {
          width: "abbreviated",
          context: "formatting"
        }) || i.quarter(t, {
          width: "narrow",
          context: "formatting"
        });
      // 1, 2, 3, 4 (narrow quarter; could be not numerical)
      case "QQQQQ":
        return i.quarter(t, {
          width: "narrow",
          context: "formatting"
        });
      // 1st quarter, 2nd quarter, ...
      case "QQQQ":
      default:
        return i.quarter(t, {
          width: "wide",
          context: "formatting"
        }) || i.quarter(t, {
          width: "abbreviated",
          context: "formatting"
        }) || i.quarter(t, {
          width: "narrow",
          context: "formatting"
        });
    }
  }
  validate(t, r) {
    return r >= 1 && r <= 4;
  }
  set(t, r, i) {
    return t.setMonth((i - 1) * 3, 1), t.setHours(0, 0, 0, 0), t;
  }
}
class sC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 120);
    c(this, "incompatibleTokens", [
      "Y",
      "R",
      "Q",
      "M",
      "L",
      "w",
      "I",
      "d",
      "D",
      "i",
      "e",
      "c",
      "t",
      "T"
    ]);
  }
  parse(t, r, i) {
    switch (r) {
      // 1, 2, 3, 4
      case "q":
      case "qq":
        return le(r.length, t);
      // 1st, 2nd, 3rd, 4th
      case "qo":
        return i.ordinalNumber(t, { unit: "quarter" });
      // Q1, Q2, Q3, Q4
      case "qqq":
        return i.quarter(t, {
          width: "abbreviated",
          context: "standalone"
        }) || i.quarter(t, {
          width: "narrow",
          context: "standalone"
        });
      // 1, 2, 3, 4 (narrow quarter; could be not numerical)
      case "qqqqq":
        return i.quarter(t, {
          width: "narrow",
          context: "standalone"
        });
      // 1st quarter, 2nd quarter, ...
      case "qqqq":
      default:
        return i.quarter(t, {
          width: "wide",
          context: "standalone"
        }) || i.quarter(t, {
          width: "abbreviated",
          context: "standalone"
        }) || i.quarter(t, {
          width: "narrow",
          context: "standalone"
        });
    }
  }
  validate(t, r) {
    return r >= 1 && r <= 4;
  }
  set(t, r, i) {
    return t.setMonth((i - 1) * 3, 1), t.setHours(0, 0, 0, 0), t;
  }
}
class oC extends X {
  constructor() {
    super(...arguments);
    c(this, "incompatibleTokens", [
      "Y",
      "R",
      "q",
      "Q",
      "L",
      "w",
      "I",
      "D",
      "i",
      "e",
      "c",
      "t",
      "T"
    ]);
    c(this, "priority", 110);
  }
  parse(t, r, i) {
    const s = (o) => o - 1;
    switch (r) {
      // 1, 2, ..., 12
      case "M":
        return me(
          se(pe.month, t),
          s
        );
      // 01, 02, ..., 12
      case "MM":
        return me(le(2, t), s);
      // 1st, 2nd, ..., 12th
      case "Mo":
        return me(
          i.ordinalNumber(t, {
            unit: "month"
          }),
          s
        );
      // Jan, Feb, ..., Dec
      case "MMM":
        return i.month(t, {
          width: "abbreviated",
          context: "formatting"
        }) || i.month(t, { width: "narrow", context: "formatting" });
      // J, F, ..., D
      case "MMMMM":
        return i.month(t, {
          width: "narrow",
          context: "formatting"
        });
      // January, February, ..., December
      case "MMMM":
      default:
        return i.month(t, { width: "wide", context: "formatting" }) || i.month(t, {
          width: "abbreviated",
          context: "formatting"
        }) || i.month(t, { width: "narrow", context: "formatting" });
    }
  }
  validate(t, r) {
    return r >= 0 && r <= 11;
  }
  set(t, r, i) {
    return t.setMonth(i, 1), t.setHours(0, 0, 0, 0), t;
  }
}
class aC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 110);
    c(this, "incompatibleTokens", [
      "Y",
      "R",
      "q",
      "Q",
      "M",
      "w",
      "I",
      "D",
      "i",
      "e",
      "c",
      "t",
      "T"
    ]);
  }
  parse(t, r, i) {
    const s = (o) => o - 1;
    switch (r) {
      // 1, 2, ..., 12
      case "L":
        return me(
          se(pe.month, t),
          s
        );
      // 01, 02, ..., 12
      case "LL":
        return me(le(2, t), s);
      // 1st, 2nd, ..., 12th
      case "Lo":
        return me(
          i.ordinalNumber(t, {
            unit: "month"
          }),
          s
        );
      // Jan, Feb, ..., Dec
      case "LLL":
        return i.month(t, {
          width: "abbreviated",
          context: "standalone"
        }) || i.month(t, { width: "narrow", context: "standalone" });
      // J, F, ..., D
      case "LLLLL":
        return i.month(t, {
          width: "narrow",
          context: "standalone"
        });
      // January, February, ..., December
      case "LLLL":
      default:
        return i.month(t, { width: "wide", context: "standalone" }) || i.month(t, {
          width: "abbreviated",
          context: "standalone"
        }) || i.month(t, { width: "narrow", context: "standalone" });
    }
  }
  validate(t, r) {
    return r >= 0 && r <= 11;
  }
  set(t, r, i) {
    return t.setMonth(i, 1), t.setHours(0, 0, 0, 0), t;
  }
}
function uC(n, e, t) {
  const r = Te(n, t?.in), i = Dc(r, t) - e;
  return r.setDate(r.getDate() - i * 7), Te(r, t?.in);
}
class cC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 100);
    c(this, "incompatibleTokens", [
      "y",
      "R",
      "u",
      "q",
      "Q",
      "M",
      "L",
      "I",
      "d",
      "D",
      "i",
      "t",
      "T"
    ]);
  }
  parse(t, r, i) {
    switch (r) {
      case "w":
        return se(pe.week, t);
      case "wo":
        return i.ordinalNumber(t, { unit: "week" });
      default:
        return le(r.length, t);
    }
  }
  validate(t, r) {
    return r >= 1 && r <= 53;
  }
  set(t, r, i, s) {
    return tn(uC(t, i, s), s);
  }
}
function lC(n, e, t) {
  const r = Te(n, t?.in), i = Fc(r, t) - e;
  return r.setDate(r.getDate() - i * 7), r;
}
class hC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 100);
    c(this, "incompatibleTokens", [
      "y",
      "Y",
      "u",
      "q",
      "Q",
      "M",
      "L",
      "w",
      "d",
      "D",
      "e",
      "c",
      "t",
      "T"
    ]);
  }
  parse(t, r, i) {
    switch (r) {
      case "I":
        return se(pe.week, t);
      case "Io":
        return i.ordinalNumber(t, { unit: "week" });
      default:
        return le(r.length, t);
    }
  }
  validate(t, r) {
    return r >= 1 && r <= 53;
  }
  set(t, r, i) {
    return qn(lC(t, i));
  }
}
const dC = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31], fC = [
  31,
  29,
  31,
  30,
  31,
  30,
  31,
  31,
  30,
  31,
  30,
  31
];
class pC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 90);
    c(this, "subPriority", 1);
    c(this, "incompatibleTokens", [
      "Y",
      "R",
      "q",
      "Q",
      "w",
      "I",
      "D",
      "i",
      "e",
      "c",
      "t",
      "T"
    ]);
  }
  parse(t, r, i) {
    switch (r) {
      case "d":
        return se(pe.date, t);
      case "do":
        return i.ordinalNumber(t, { unit: "date" });
      default:
        return le(r.length, t);
    }
  }
  validate(t, r) {
    const i = t.getFullYear(), s = Wc(i), o = t.getMonth();
    return s ? r >= 1 && r <= fC[o] : r >= 1 && r <= dC[o];
  }
  set(t, r, i) {
    return t.setDate(i), t.setHours(0, 0, 0, 0), t;
  }
}
class mC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 90);
    c(this, "subpriority", 1);
    c(this, "incompatibleTokens", [
      "Y",
      "R",
      "q",
      "Q",
      "M",
      "L",
      "w",
      "I",
      "d",
      "E",
      "i",
      "e",
      "c",
      "t",
      "T"
    ]);
  }
  parse(t, r, i) {
    switch (r) {
      case "D":
      case "DD":
        return se(pe.dayOfYear, t);
      case "Do":
        return i.ordinalNumber(t, { unit: "date" });
      default:
        return le(r.length, t);
    }
  }
  validate(t, r) {
    const i = t.getFullYear();
    return Wc(i) ? r >= 1 && r <= 366 : r >= 1 && r <= 365;
  }
  set(t, r, i) {
    return t.setMonth(0, i), t.setHours(0, 0, 0, 0), t;
  }
}
function Do(n, e, t) {
  const r = pr(), i = t?.weekStartsOn ?? t?.locale?.options?.weekStartsOn ?? r.weekStartsOn ?? r.locale?.options?.weekStartsOn ?? 0, s = Te(n, t?.in), o = s.getDay(), u = (e % 7 + 7) % 7, l = 7 - i, h = e < 0 || e > 6 ? e - (o + l) % 7 : (u + l) % 7 - (o + l) % 7;
  return Lc(s, h, t);
}
class gC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 90);
    c(this, "incompatibleTokens", ["D", "i", "e", "c", "t", "T"]);
  }
  parse(t, r, i) {
    switch (r) {
      // Tue
      case "E":
      case "EE":
      case "EEE":
        return i.day(t, {
          width: "abbreviated",
          context: "formatting"
        }) || i.day(t, { width: "short", context: "formatting" }) || i.day(t, { width: "narrow", context: "formatting" });
      // T
      case "EEEEE":
        return i.day(t, {
          width: "narrow",
          context: "formatting"
        });
      // Tu
      case "EEEEEE":
        return i.day(t, { width: "short", context: "formatting" }) || i.day(t, { width: "narrow", context: "formatting" });
      // Tuesday
      case "EEEE":
      default:
        return i.day(t, { width: "wide", context: "formatting" }) || i.day(t, {
          width: "abbreviated",
          context: "formatting"
        }) || i.day(t, { width: "short", context: "formatting" }) || i.day(t, { width: "narrow", context: "formatting" });
    }
  }
  validate(t, r) {
    return r >= 0 && r <= 6;
  }
  set(t, r, i, s) {
    return t = Do(t, i, s), t.setHours(0, 0, 0, 0), t;
  }
}
class yC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 90);
    c(this, "incompatibleTokens", [
      "y",
      "R",
      "u",
      "q",
      "Q",
      "M",
      "L",
      "I",
      "d",
      "D",
      "E",
      "i",
      "c",
      "t",
      "T"
    ]);
  }
  parse(t, r, i, s) {
    const o = (a) => {
      const u = Math.floor((a - 1) / 7) * 7;
      return (a + s.weekStartsOn + 6) % 7 + u;
    };
    switch (r) {
      // 3
      case "e":
      case "ee":
        return me(le(r.length, t), o);
      // 3rd
      case "eo":
        return me(
          i.ordinalNumber(t, {
            unit: "day"
          }),
          o
        );
      // Tue
      case "eee":
        return i.day(t, {
          width: "abbreviated",
          context: "formatting"
        }) || i.day(t, { width: "short", context: "formatting" }) || i.day(t, { width: "narrow", context: "formatting" });
      // T
      case "eeeee":
        return i.day(t, {
          width: "narrow",
          context: "formatting"
        });
      // Tu
      case "eeeeee":
        return i.day(t, { width: "short", context: "formatting" }) || i.day(t, { width: "narrow", context: "formatting" });
      // Tuesday
      case "eeee":
      default:
        return i.day(t, { width: "wide", context: "formatting" }) || i.day(t, {
          width: "abbreviated",
          context: "formatting"
        }) || i.day(t, { width: "short", context: "formatting" }) || i.day(t, { width: "narrow", context: "formatting" });
    }
  }
  validate(t, r) {
    return r >= 0 && r <= 6;
  }
  set(t, r, i, s) {
    return t = Do(t, i, s), t.setHours(0, 0, 0, 0), t;
  }
}
class TC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 90);
    c(this, "incompatibleTokens", [
      "y",
      "R",
      "u",
      "q",
      "Q",
      "M",
      "L",
      "I",
      "d",
      "D",
      "E",
      "i",
      "e",
      "t",
      "T"
    ]);
  }
  parse(t, r, i, s) {
    const o = (a) => {
      const u = Math.floor((a - 1) / 7) * 7;
      return (a + s.weekStartsOn + 6) % 7 + u;
    };
    switch (r) {
      // 3
      case "c":
      case "cc":
        return me(le(r.length, t), o);
      // 3rd
      case "co":
        return me(
          i.ordinalNumber(t, {
            unit: "day"
          }),
          o
        );
      // Tue
      case "ccc":
        return i.day(t, {
          width: "abbreviated",
          context: "standalone"
        }) || i.day(t, { width: "short", context: "standalone" }) || i.day(t, { width: "narrow", context: "standalone" });
      // T
      case "ccccc":
        return i.day(t, {
          width: "narrow",
          context: "standalone"
        });
      // Tu
      case "cccccc":
        return i.day(t, { width: "short", context: "standalone" }) || i.day(t, { width: "narrow", context: "standalone" });
      // Tuesday
      case "cccc":
      default:
        return i.day(t, { width: "wide", context: "standalone" }) || i.day(t, {
          width: "abbreviated",
          context: "standalone"
        }) || i.day(t, { width: "short", context: "standalone" }) || i.day(t, { width: "narrow", context: "standalone" });
    }
  }
  validate(t, r) {
    return r >= 0 && r <= 6;
  }
  set(t, r, i, s) {
    return t = Do(t, i, s), t.setHours(0, 0, 0, 0), t;
  }
}
function EC(n, e, t) {
  const r = Te(n, t?.in), i = VE(r, t), s = e - i;
  return Lc(r, s, t);
}
class CC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 90);
    c(this, "incompatibleTokens", [
      "y",
      "Y",
      "u",
      "q",
      "Q",
      "M",
      "L",
      "w",
      "d",
      "D",
      "E",
      "e",
      "c",
      "t",
      "T"
    ]);
  }
  parse(t, r, i) {
    const s = (o) => o === 0 ? 7 : o;
    switch (r) {
      // 2
      case "i":
      case "ii":
        return le(r.length, t);
      // 2nd
      case "io":
        return i.ordinalNumber(t, { unit: "day" });
      // Tue
      case "iii":
        return me(
          i.day(t, {
            width: "abbreviated",
            context: "formatting"
          }) || i.day(t, {
            width: "short",
            context: "formatting"
          }) || i.day(t, {
            width: "narrow",
            context: "formatting"
          }),
          s
        );
      // T
      case "iiiii":
        return me(
          i.day(t, {
            width: "narrow",
            context: "formatting"
          }),
          s
        );
      // Tu
      case "iiiiii":
        return me(
          i.day(t, {
            width: "short",
            context: "formatting"
          }) || i.day(t, {
            width: "narrow",
            context: "formatting"
          }),
          s
        );
      // Tuesday
      case "iiii":
      default:
        return me(
          i.day(t, {
            width: "wide",
            context: "formatting"
          }) || i.day(t, {
            width: "abbreviated",
            context: "formatting"
          }) || i.day(t, {
            width: "short",
            context: "formatting"
          }) || i.day(t, {
            width: "narrow",
            context: "formatting"
          }),
          s
        );
    }
  }
  validate(t, r) {
    return r >= 1 && r <= 7;
  }
  set(t, r, i) {
    return t = EC(t, i), t.setHours(0, 0, 0, 0), t;
  }
}
class AC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 80);
    c(this, "incompatibleTokens", ["b", "B", "H", "k", "t", "T"]);
  }
  parse(t, r, i) {
    switch (r) {
      case "a":
      case "aa":
      case "aaa":
        return i.dayPeriod(t, {
          width: "abbreviated",
          context: "formatting"
        }) || i.dayPeriod(t, {
          width: "narrow",
          context: "formatting"
        });
      case "aaaaa":
        return i.dayPeriod(t, {
          width: "narrow",
          context: "formatting"
        });
      case "aaaa":
      default:
        return i.dayPeriod(t, {
          width: "wide",
          context: "formatting"
        }) || i.dayPeriod(t, {
          width: "abbreviated",
          context: "formatting"
        }) || i.dayPeriod(t, {
          width: "narrow",
          context: "formatting"
        });
    }
  }
  set(t, r, i) {
    return t.setHours(Fo(i), 0, 0, 0), t;
  }
}
class bC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 80);
    c(this, "incompatibleTokens", ["a", "B", "H", "k", "t", "T"]);
  }
  parse(t, r, i) {
    switch (r) {
      case "b":
      case "bb":
      case "bbb":
        return i.dayPeriod(t, {
          width: "abbreviated",
          context: "formatting"
        }) || i.dayPeriod(t, {
          width: "narrow",
          context: "formatting"
        });
      case "bbbbb":
        return i.dayPeriod(t, {
          width: "narrow",
          context: "formatting"
        });
      case "bbbb":
      default:
        return i.dayPeriod(t, {
          width: "wide",
          context: "formatting"
        }) || i.dayPeriod(t, {
          width: "abbreviated",
          context: "formatting"
        }) || i.dayPeriod(t, {
          width: "narrow",
          context: "formatting"
        });
    }
  }
  set(t, r, i) {
    return t.setHours(Fo(i), 0, 0, 0), t;
  }
}
class wC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 80);
    c(this, "incompatibleTokens", ["a", "b", "t", "T"]);
  }
  parse(t, r, i) {
    switch (r) {
      case "B":
      case "BB":
      case "BBB":
        return i.dayPeriod(t, {
          width: "abbreviated",
          context: "formatting"
        }) || i.dayPeriod(t, {
          width: "narrow",
          context: "formatting"
        });
      case "BBBBB":
        return i.dayPeriod(t, {
          width: "narrow",
          context: "formatting"
        });
      case "BBBB":
      default:
        return i.dayPeriod(t, {
          width: "wide",
          context: "formatting"
        }) || i.dayPeriod(t, {
          width: "abbreviated",
          context: "formatting"
        }) || i.dayPeriod(t, {
          width: "narrow",
          context: "formatting"
        });
    }
  }
  set(t, r, i) {
    return t.setHours(Fo(i), 0, 0, 0), t;
  }
}
class IC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 70);
    c(this, "incompatibleTokens", ["H", "K", "k", "t", "T"]);
  }
  parse(t, r, i) {
    switch (r) {
      case "h":
        return se(pe.hour12h, t);
      case "ho":
        return i.ordinalNumber(t, { unit: "hour" });
      default:
        return le(r.length, t);
    }
  }
  validate(t, r) {
    return r >= 1 && r <= 12;
  }
  set(t, r, i) {
    const s = t.getHours() >= 12;
    return s && i < 12 ? t.setHours(i + 12, 0, 0, 0) : !s && i === 12 ? t.setHours(0, 0, 0, 0) : t.setHours(i, 0, 0, 0), t;
  }
}
class vC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 70);
    c(this, "incompatibleTokens", ["a", "b", "h", "K", "k", "t", "T"]);
  }
  parse(t, r, i) {
    switch (r) {
      case "H":
        return se(pe.hour23h, t);
      case "Ho":
        return i.ordinalNumber(t, { unit: "hour" });
      default:
        return le(r.length, t);
    }
  }
  validate(t, r) {
    return r >= 0 && r <= 23;
  }
  set(t, r, i) {
    return t.setHours(i, 0, 0, 0), t;
  }
}
class OC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 70);
    c(this, "incompatibleTokens", ["h", "H", "k", "t", "T"]);
  }
  parse(t, r, i) {
    switch (r) {
      case "K":
        return se(pe.hour11h, t);
      case "Ko":
        return i.ordinalNumber(t, { unit: "hour" });
      default:
        return le(r.length, t);
    }
  }
  validate(t, r) {
    return r >= 0 && r <= 11;
  }
  set(t, r, i) {
    return t.getHours() >= 12 && i < 12 ? t.setHours(i + 12, 0, 0, 0) : t.setHours(i, 0, 0, 0), t;
  }
}
class _C extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 70);
    c(this, "incompatibleTokens", ["a", "b", "h", "H", "K", "t", "T"]);
  }
  parse(t, r, i) {
    switch (r) {
      case "k":
        return se(pe.hour24h, t);
      case "ko":
        return i.ordinalNumber(t, { unit: "hour" });
      default:
        return le(r.length, t);
    }
  }
  validate(t, r) {
    return r >= 1 && r <= 24;
  }
  set(t, r, i) {
    const s = i <= 24 ? i % 24 : i;
    return t.setHours(s, 0, 0, 0), t;
  }
}
class xC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 60);
    c(this, "incompatibleTokens", ["t", "T"]);
  }
  parse(t, r, i) {
    switch (r) {
      case "m":
        return se(pe.minute, t);
      case "mo":
        return i.ordinalNumber(t, { unit: "minute" });
      default:
        return le(r.length, t);
    }
  }
  validate(t, r) {
    return r >= 0 && r <= 59;
  }
  set(t, r, i) {
    return t.setMinutes(i, 0, 0), t;
  }
}
class RC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 50);
    c(this, "incompatibleTokens", ["t", "T"]);
  }
  parse(t, r, i) {
    switch (r) {
      case "s":
        return se(pe.second, t);
      case "so":
        return i.ordinalNumber(t, { unit: "second" });
      default:
        return le(r.length, t);
    }
  }
  validate(t, r) {
    return r >= 0 && r <= 59;
  }
  set(t, r, i) {
    return t.setSeconds(i, 0), t;
  }
}
class NC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 30);
    c(this, "incompatibleTokens", ["t", "T"]);
  }
  parse(t, r) {
    const i = (s) => Math.trunc(s * Math.pow(10, -r.length + 3));
    return me(le(r.length, t), i);
  }
  set(t, r, i) {
    return t.setMilliseconds(i), t;
  }
}
class PC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 10);
    c(this, "incompatibleTokens", ["t", "T", "x"]);
  }
  parse(t, r) {
    switch (r) {
      case "X":
        return wt(
          bt.basicOptionalMinutes,
          t
        );
      case "XX":
        return wt(bt.basic, t);
      case "XXXX":
        return wt(
          bt.basicOptionalSeconds,
          t
        );
      case "XXXXX":
        return wt(
          bt.extendedOptionalSeconds,
          t
        );
      case "XXX":
      default:
        return wt(bt.extended, t);
    }
  }
  set(t, r, i) {
    return r.timestampIsSet ? t : xe(
      t,
      t.getTime() - Li(t) - i
    );
  }
}
class LC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 10);
    c(this, "incompatibleTokens", ["t", "T", "X"]);
  }
  parse(t, r) {
    switch (r) {
      case "x":
        return wt(
          bt.basicOptionalMinutes,
          t
        );
      case "xx":
        return wt(bt.basic, t);
      case "xxxx":
        return wt(
          bt.basicOptionalSeconds,
          t
        );
      case "xxxxx":
        return wt(
          bt.extendedOptionalSeconds,
          t
        );
      case "xxx":
      default:
        return wt(bt.extended, t);
    }
  }
  set(t, r, i) {
    return r.timestampIsSet ? t : xe(
      t,
      t.getTime() - Li(t) - i
    );
  }
}
class SC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 40);
    c(this, "incompatibleTokens", "*");
  }
  parse(t) {
    return Hc(t);
  }
  set(t, r, i) {
    return [xe(t, i * 1e3), { timestampIsSet: !0 }];
  }
}
class MC extends X {
  constructor() {
    super(...arguments);
    c(this, "priority", 20);
    c(this, "incompatibleTokens", "*");
  }
  parse(t) {
    return Hc(t);
  }
  set(t, r, i) {
    return [xe(t, i), { timestampIsSet: !0 }];
  }
}
const kC = {
  G: new JE(),
  y: new eC(),
  Y: new tC(),
  R: new nC(),
  u: new rC(),
  Q: new iC(),
  q: new sC(),
  M: new oC(),
  L: new aC(),
  w: new cC(),
  I: new hC(),
  d: new pC(),
  D: new mC(),
  E: new gC(),
  e: new yC(),
  c: new TC(),
  i: new CC(),
  a: new AC(),
  b: new bC(),
  B: new wC(),
  h: new IC(),
  H: new vC(),
  K: new OC(),
  k: new _C(),
  m: new xC(),
  s: new RC(),
  S: new NC(),
  X: new PC(),
  x: new LC(),
  t: new SC(),
  T: new MC()
}, FC = /[yYQqMLwIdDecihHKkms]o|(\w)\1*|''|'(''|[^'])+('|$)|./g, DC = /P+p+|P+|p+|''|'(''|[^'])+('|$)|./g, UC = /^'([^]*?)'?$/, BC = /''/g, $C = /\S/, GC = /[a-zA-Z]/;
function HC(n, e, t, r) {
  const i = () => xe(t, NaN), s = KE(), o = s.locale ?? kc, a = s.firstWeekContainsDate ?? s.locale?.options?.firstWeekContainsDate ?? 1, u = s.weekStartsOn ?? s.locale?.options?.weekStartsOn ?? 0;
  if (!e)
    return n ? i() : Te(t, r?.in);
  const l = {
    firstWeekContainsDate: a,
    weekStartsOn: u,
    locale: o
  }, h = [new ZE(r?.in, t)], d = e.match(DC).map((y) => {
    const T = y[0];
    if (T in ks) {
      const C = ks[T];
      return C(y, o.formatLong);
    }
    return y;
  }).join("").match(FC), f = [];
  for (let y of d) {
    $c(y) && Fs(y, e, n), Bc(y) && Fs(y, e, n);
    const T = y[0], C = kC[T];
    if (C) {
      const { incompatibleTokens: E } = C;
      if (Array.isArray(E)) {
        const P = f.find(
          (Y) => E.includes(Y.token) || Y.token === T
        );
        if (P)
          throw new RangeError(
            `The format string mustn't contain \`${P.fullToken}\` and \`${y}\` at the same time`
          );
      } else if (C.incompatibleTokens === "*" && f.length > 0)
        throw new RangeError(
          `The format string mustn't contain \`${y}\` and any other token at the same time`
        );
      f.push({ token: T, fullToken: y });
      const I = C.run(
        n,
        y,
        o.match,
        l
      );
      if (!I)
        return i();
      h.push(I.setter), n = I.rest;
    } else {
      if (T.match(GC))
        throw new RangeError(
          "Format string contains an unescaped latin alphabet character `" + T + "`"
        );
      if (y === "''" ? y = "'" : T === "'" && (y = jC(y)), n.indexOf(y) === 0)
        n = n.slice(y.length);
      else
        return i();
    }
  }
  if (n.length > 0 && $C.test(n))
    return i();
  const A = h.map((y) => y.priority).sort((y, T) => T - y).filter((y, T, C) => C.indexOf(y) === T).map(
    (y) => h.filter((T) => T.priority === y).sort((T, C) => C.subPriority - T.subPriority)
  ).map((y) => y[0]);
  let w = Te(t, r?.in);
  if (isNaN(+w)) return i();
  const N = {};
  for (const y of A) {
    if (!y.validate(w, l))
      return i();
    const T = y.set(w, N, l);
    Array.isArray(T) ? (w = T[0], Object.assign(N, T[1])) : w = T;
  }
  return w;
}
function jC(n) {
  return n.match(UC)[1].replace(BC, "'");
}
class ye {
  static formatValue(e, t) {
    return typeof e == "number" ? this.formatNumber(e, t) : e instanceof Date ? this.formatDate(e, t) : e.toString();
  }
  static formatNumber(e, t) {
    return e.toFixed(t.fractionDigits);
  }
  static formatDate(e, t) {
    return t.dateFractions == De.Date ? Es(e, "dd.MM.yyyy") : t.dateFractions == De.Time ? Es(e, "HH:mm:ss") : Es(e, "dd.MM.yyyy HH:mm:ss");
  }
  static getAlignmentAtLeft(e) {
    return e.properties.get("ГоризонтальноеПоложениеВГруппе") === "Центр" || e.properties.get("ГоризонтальноеПоложениеВГруппе") === "Право" ? Vn.LABEL + " " : e.properties.get("ГоризонтальноеПоложениеВГруппе") === "Центр" ? Kn.LABEL + " " : "";
  }
  static getAlignmentAtRight(e) {
    return e.properties.get("ГоризонтальноеПоложениеВГруппе") === "Центр" ? " " + Kn.LABEL : this.isStretch(e) ? " " + Vn.LABEL : "";
  }
  static excludeStretchProperties(e, t) {
    this.isStretch(t) && e.push("РастягиватьПоГоризонтали");
  }
  static isStretch(e) {
    return e.getProperty("РастягиватьПоГоризонтали") === !0;
  }
  static getCheckboxString(e, t, r = "Флажок", i = !1, s = "Лево") {
    if (!t)
      return e;
    let o = "";
    r === "Выключатель" ? o = i ? " |1" : "0| " : o = i ? "X" : " ";
    const a = `[${o}]`;
    return e ? s === "Право" ? `${a} ${e}` : `${e} ${a}` : a;
  }
  static getRadioButtonItemString(e, t = !1) {
    const i = `(${t ? "X" : " "})`;
    return e ? `${i}${e}` : i;
  }
  static distributeNumberWithAlignment(e, t) {
    const r = [];
    if (t.reduce((d, f) => d + f, 0) >= e)
      return [...t];
    const s = Math.floor(e / t.length), o = [], a = [];
    t.forEach((d, f) => {
      d >= s ? (o.push(f), r[f] = d) : (a.push(f), r[f] = 0);
    });
    let u = e - o.reduce((d, f) => d + t[f], 0);
    const l = a.length;
    if (l === 0)
      return r;
    const h = Math.floor(u / l);
    return a.forEach((d, f) => {
      const A = f === a.length - 1 ? h + (u - h * l) : h;
      r[d] = A;
    }), r;
  }
}
class WC {
  format(e) {
    const t = pn.LABEL;
    let r = ye.getAlignmentAtLeft(e);
    r += e.properties.get("Заголовок") ?? "", r += qt.LABEL + " ";
    let i = "";
    e.value && (i = e.value);
    const s = this.getModificators(e);
    s.length > 0 && (i += t.repeat(2) + s);
    let o = [
      "КнопкаВыпадающегоСписка",
      "КнопкаВыбора",
      "КнопкаОчистки",
      "КнопкаРегулирования",
      "КнопкаОткрытия",
      "ГоризонтальноеПоложениеВГруппе",
      "Заголовок"
    ];
    ye.excludeStretchProperties(o, e), this.isMultiline(e) && (o.push("Высота"), o.push("МногострочныйРежим"));
    const u = ce.getPropertiesFormatter().format(e, {
      excludeProperties: o
    });
    let l = r + i + u.join("") + ye.getAlignmentAtRight(e);
    return l += this.getMultilineString(e, r.length, i.length), [l];
  }
  isMultiline(e) {
    const t = e.getProperty("Высота");
    return e.getProperty("МногострочныйРежим") === !0 && t > 1;
  }
  getMultilineString(e, t, r) {
    if (!this.isMultiline(e))
      return "";
    const i = pn.LABEL, s = e.getProperty("Высота");
    return (`
` + " ".repeat(t) + i.repeat(r)).repeat(s - 1);
  }
  getModificators(e) {
    const t = {
      КнопкаВыбора: "В",
      КнопкаВыпадающегоСписка: "С",
      КнопкаОчистки: "Х",
      КнопкаОткрытия: "О",
      КнопкаРегулирования: "Д"
    };
    return Object.keys(t).filter((r) => e.properties.get(r) !== void 0).map((r) => t[r]).join("");
  }
}
class YC {
  format(e) {
    let t = ["ГоризонтальноеПоложениеВГруппе", "Заголовок"];
    ye.excludeStretchProperties(t, e);
    const i = new Xn().format(e, { excludeProperties: t });
    let s = ye.getAlignmentAtLeft(e);
    return s += e.properties.get("Заголовок") ?? "", s += i.join(""), s += ye.getAlignmentAtRight(e), [s];
  }
}
class KC {
  format(e) {
    const t = " " + ni.LABEL, r = " " + rs.LABEL, s = ce.getPropertiesFormatter().formatSingleLine(e);
    let o = [];
    o.push(...s);
    let a = [], u = !0;
    for (const h of e.items)
      a.push(
        ce.getFormatter(h).format(h, { addIndent: u })
      ), u = !1;
    let l = this.mergeHorizontally(t, r, ...a);
    return o.push(...l), o;
  }
  mergeHorizontally(e, t, ...r) {
    const i = Math.max(...r.map((a) => a.length)), s = r.map((a) => a.length > 0 ? a[0].length : 0), o = [];
    for (let a = 0; a < i; a++) {
      let u = "";
      const l = a == 0 ? e : t;
      for (let h = 0; h < r.length; h++) {
        h > 0 && (u += l);
        const d = a < r[h].length ? r[h][a] : " ".repeat(s[h]);
        u += d;
      }
      o.push(u);
    }
    return o;
  }
}
class VC {
  format(e, t = { addIndent: !1, onlyItems: !1 }) {
    const r = t.addIndent && !t.onlyItems ? "  " : "";
    let i = [];
    if (!t.onlyItems) {
      const s = this.getHeader(e, t.addIndent);
      i.push(s);
    }
    return i.push(...Mo.format(e.items, r)), t.onlyItems || (i = this.addSpaces(i)), i;
  }
  getMaxLength(e) {
    return e.reduce((t, r) => Math.max(t, r.length), 0);
  }
  addSpaces(e) {
    const t = this.getMaxLength(e);
    return e.map((r) => r.padEnd(t, " "));
  }
  getHeader(e, t) {
    const r = ["Заголовок", "Поведение"], i = this.getLevelDisplay(e);
    i.display || r.push("Отображение");
    const o = new Xn().format(e, { excludeProperties: r });
    let a = i.level;
    t || a--;
    let u = ni.LABEL.repeat(a);
    return u += e.properties.get("Заголовок") ?? "", u += o, u;
  }
  getLevelDisplay(e) {
    const t = { level: 1, display: !1 }, r = e.getProperty("Отображение")?.toString().toLowerCase(), i = e.getProperty("Поведение")?.toString().toLowerCase(), s = /* @__PURE__ */ new Map([
      ["свертываемая", 5],
      ["всплывающая", 6]
    ]);
    if (i && s.has(i))
      return t.level = s.get(i) ?? 1, r && r !== "обычноевыделение" && (t.display = !0), t;
    const o = /* @__PURE__ */ new Map([
      ["нет", 1],
      ["слабоевыделение", 2],
      ["обычноевыделение", 3],
      ["сильноевыделение", 4]
    ]);
    return r && o.has(r) && (t.level = o.get(r) ?? 1), t;
  }
}
class zC {
  format(e) {
    let t = ["Заголовок", "ГоризонтальноеПоложениеВГруппе", "ПоложениеЗаголовка", "ВидФлажка"];
    ye.excludeStretchProperties(t, e);
    const i = ce.getPropertiesFormatter().format(e, { excludeProperties: t });
    let s = e.getProperty("Заголовок"), o = ye.getAlignmentAtLeft(e);
    return o += ye.getCheckboxString(
      s,
      !0,
      e.getProperty("ВидФлажка"),
      e.value,
      e.getProperty("ПоложениеЗаголовка")
    ), o += i.join(""), o += ye.getAlignmentAtRight(e), [o];
  }
}
class qC {
  format(e) {
    let t = ["Заголовок", "ГоризонтальноеПоложениеВГруппе", "СписокВыбора"];
    ye.excludeStretchProperties(t, e);
    const i = ce.getPropertiesFormatter().format(e, { excludeProperties: t });
    let s = ye.getAlignmentAtLeft(e), o = e.getProperty("Заголовок");
    o && (s += o + ": ");
    let a = e.getProperty("СписокВыбора");
    return s += this.formatItems(a, e.value).join(" "), s += i.join(""), s += ye.getAlignmentAtRight(e), [s];
  }
  formatItems(e, t) {
    let r = [];
    for (let i = 0; i < e.length; i++) {
      const s = e[i];
      r.push(ye.getRadioButtonItemString(s, i === t));
    }
    return r;
  }
}
class XC {
  format(e) {
    const r = [], i = this.getHeader(e);
    return r.push(i), r.push(...Mo.format(e.items, "  ")), r;
  }
  getHeader(e) {
    const t = ["Заголовок"], i = new Xn().format(e, { excludeProperties: t });
    let s = is.LABEL;
    return s += e.properties.get("Заголовок") ?? "", s += i, s;
  }
}
class QC {
  format(e) {
    const t = [], i = ce.getPropertiesFormatter().formatSingleLine(e);
    i.length > 0 && t.push(...i);
    for (const s of e.items) {
      const o = ce.getFormatter(s).format(s);
      t.push(...o);
    }
    return t;
  }
}
const ZC = " " + en.LABEL + " ", JC = Br.LABEL, eA = fr.LABEL;
class tA {
  format(e) {
    const t = ["ГоризонтальноеПоложениеВГруппе"];
    ye.excludeStretchProperties(t, e);
    const i = ce.getPropertiesFormatter().formatSingleLine(e, { excludeProperties: t }), s = e.getAllButtons(), { firstLineText: o, hasMenu: a } = this.formatFirstLine(s);
    return a ? this.formatWithMenu(o, s, e, i) : [this.formatSingleLine(o, e, i)];
  }
  formatFirstLine(e) {
    const t = [];
    let r = !1;
    for (const i of e) {
      i.elementKind === "Подменю" && (r = !0);
      const s = ce.getFormatter(i).format(i);
      t.push(s.join(""));
    }
    return {
      firstLineText: t.join(ZC),
      hasMenu: r
    };
  }
  formatSingleLine(e, t, r) {
    let i = ye.getAlignmentAtLeft(t);
    return i += zn.LABEL + " ", e.length > 0 && (i += e + " "), i += Gr.LABEL + r.join(""), i += ye.getAlignmentAtRight(t), i;
  }
  formatWithMenu(e, t, r, i) {
    const s = [zn.LABEL + " " + e];
    for (const a of t)
      a.elementKind === "Подменю" && this.formatMenuLine(s, a, 0);
    const o = s.pop();
    return s.push(o + " " + Gr.LABEL + i.join("") + ye.getAlignmentAtRight(r)), s;
  }
  formatMenuLine(e, t, r) {
    if (t.elementKind === "ГруппаКнопок") {
      e.push(this.getTextWithLevel(eA, r)), this.formatMenuLineSubitems(e, t, r + 1);
      return;
    }
    const i = r === 0, s = ce.getFormatter(t).format(t, i).join("");
    e.push(this.getTextWithLevel(s, r)), t.elementKind === "Подменю" && this.formatMenuLineSubitems(e, t, r + 1);
  }
  formatMenuLineSubitems(e, t, r) {
    const i = t.items;
    for (const s of i)
      this.formatMenuLine(e, s, r);
  }
  getTextWithLevel(e, t) {
    if (t === 0)
      return e;
    const r = JC.repeat(t);
    return r ? r + " " + e : e;
  }
}
class nA {
  format(e, t = !1) {
    if (e.elementKind === "ГруппаКнопок")
      return [" " + en.LABEL];
    const r = ["Заголовок", "Картинка", "ПоложениеКартинки"], s = ce.getPropertiesFormatter().format(e, { excludeProperties: r });
    return [this.getCaption(e, t) + s];
  }
  getCaption(e, t = !1) {
    let r = e.getProperty("Картинка"), i = e.getProperty("Заголовок");
    const s = e.getProperty("ПоложениеКартинки") ?? "Лево";
    return r && (r = "@" + r), t && i && (r = void 0), r === void 0 ? i ?? "" : i === void 0 ? r : s === "Лево" ? r + " " + i : i + " " + r;
  }
}
class rA {
  format(e) {
    return [" " + fr.LABEL];
  }
}
class Mi {
  /**
   * Aligns text according to the specified alignment
   * @param value - source text
   * @param targetLength - target string length
   * @param alignment - alignment type
   * @returns aligned text
   */
  static alignText(e, t, r) {
    const i = t - e.length;
    if (r === lt.Left)
      return e + " ".repeat(i);
    if (r === lt.Right)
      return " ".repeat(i) + e;
    const s = Math.floor(i / 2), o = i - s;
    return " ".repeat(s) + e + " ".repeat(o);
  }
}
class iA {
  constructor(e) {
    c(this, "element");
    c(this, "MIN_COLUMN_WIDTH", 5);
    c(this, "calculatedLength", 0);
    c(this, "items", []);
    c(this, "cells", []);
    c(this, "value", "");
    this.element = e, this.value = ce.getFormatter(e).format(e).join(""), this.calculatedLength = Math.max(this.MIN_COLUMN_WIDTH, this.value.length + this.items.length);
  }
  getLength() {
    return this.value.length;
  }
  getAlignment() {
    return this.element.alignment;
  }
  getValue() {
    return Mi.alignText(this.value, this.getCalulatedLength(), this.getAlignment());
  }
  getEmptyValue() {
    return Mi.alignText("", this.getCalulatedLength(), this.getAlignment());
  }
  getElement() {
    return this.element;
  }
  isColumnGroup() {
    return this.element instanceof Ft;
  }
  add(e) {
    this.items.push(e);
  }
  addCell(e) {
    this.calculatedLength = Math.max(this.calculatedLength, e.getLength()), this.cells.push(e);
  }
  getCalulatedLength() {
    return this.calculatedLength;
  }
  setCalulatedLength(e) {
    this.calculatedLength = e;
  }
  calculateMaxLength() {
    let e = 0;
    for (const t of this.items)
      t.calculateMaxLength(), e += t.getCalulatedLength();
    this.calculatedLength = Math.max(this.calculatedLength, e);
  }
  calculateLength() {
    const e = this.items.map((r) => r.getCalulatedLength()), t = ye.distributeNumberWithAlignment(this.getCalulatedLength(), e);
    for (let r = 0; r < this.items.length; r++) {
      const i = this.items[r];
      i.setCalulatedLength(t[r]), i.calculateLength();
    }
  }
}
class sA {
  constructor(e, t, r, i) {
    c(this, "column");
    c(this, "value", "");
    const s = ce.getFormatter(e);
    this.value = s.format(e, { isFirst: r, level: i }).join(""), this.column = t, this.column.addCell(this);
  }
  getLength() {
    return this.value.length;
  }
  getCalulatedLength() {
    return this.column.getCalulatedLength();
  }
  getValue() {
    return Mi.alignText(this.value, this.getCalulatedLength(), this.column.getAlignment());
  }
  getEmptyValue() {
    return Mi.alignText("", this.getCalulatedLength(), this.column.getAlignment());
  }
}
class oA {
  constructor(e) {
    c(this, "column");
    this.column = e;
  }
  getLength() {
    return this.column.getLength();
  }
  getCalulatedLength() {
    return this.column.getCalulatedLength();
  }
  getValue() {
    let e = " ", t = " ";
    const r = this.column.getAlignment();
    r === lt.Right && (t = ": "), r === lt.Center && (e = " :", t = ": ");
    const i = this.getCalulatedLength() - e.length - t.length;
    return e + "-".repeat(i) + t;
  }
  getEmptyValue() {
    throw new Error("Method not implemented.");
  }
}
class aA {
  constructor(e) {
    c(this, "_table", []);
    c(this, "_columnIndent", 0);
    this.filter = e;
  }
  add(e) {
    this.addItem(e, 0), this._table.length > 0 && (this._columnIndent = this._table[0].length), this.fillColumns();
  }
  get table() {
    return this._table;
  }
  addItem(e, t = 0) {
    const r = this.getOrCreateRow(t);
    let i = t;
    (!this.filter || this.filter(e)) && (r.push(e), i++);
    for (const o of e.items)
      this.addItem(o, i);
    if (t === 0)
      return;
    const s = this.getOrCreateRow(t - 1);
    this.fillRow(s, r.length);
  }
  fillRow(e, t) {
    if (e.length === 0)
      return;
    const r = e[e.length - 1];
    e.push(...Array(t - e.length).fill(r));
  }
  fillColumns() {
    if (this._table.length === 0)
      return;
    const e = this._table[0].length;
    for (let t = 1; t < this._table.length; t++) {
      const r = this._table[t], i = this._table[t - 1];
      if (r.length === e)
        continue;
      const s = i.slice(r.length);
      r.push(...s);
    }
  }
  getOrCreateRow(e) {
    if (this._table.length > e)
      return this._table[e];
    const t = e === 0 ? [] : [...this._table[e - 1].slice(0, this._columnIndent)];
    return this._table.push(t), t;
  }
}
class uA {
  constructor() {
    c(this, "rowSeparator", en.LABEL);
  }
  format(e) {
    let t = [];
    const i = ce.getPropertiesFormatter().formatSingleLine(e);
    i.length > 0 && t.push(i.join(""));
    const s = e.columns.map((l) => this.getFormatterColumn(l)), o = this.getHeaderTable(s), a = this.getHeaderTable(s, this.compactHeaderFilter), u = [];
    return this.addHeaderRows(u, o), this.addSeparatorRow(u, a), this.addBodyRows(u, a, e.rows, 0), this.calculateLength(o), t.push(...this.renderTable(u)), t;
  }
  compactHeaderFilter(e) {
    return !e.isColumnGroup();
  }
  getFormatterColumn(e) {
    const t = new iA(e);
    return e.items.forEach((r) => {
      t.add(this.getFormatterColumn(r));
    }), t;
  }
  getHeaderTable(e, t) {
    const r = new aA(t);
    return e.forEach((i) => {
      r.add(i);
    }), r.table;
  }
  addHeaderRows(e, t) {
    t.forEach((r) => {
      e.push([...r]);
    });
  }
  addSeparatorRow(e, t) {
    if (t.length === 0)
      return;
    const r = [];
    for (const i of t[t.length - 1])
      r.push(new oA(i));
    e.push(r);
  }
  addBodyRows(e, t, r, i = 0) {
    for (const s of r)
      this.addBodyRow(e, t, s, i);
  }
  addBodyRow(e, t, r, i) {
    const s = /* @__PURE__ */ new Map();
    for (const o of t) {
      const a = [];
      let u = !0;
      for (const l of o) {
        const h = l.getElement();
        let d = s.get(h);
        if (!d) {
          let f = r.getByColumn(h) ?? new Qe();
          d = new sA(f, l, u, i), s.set(h, d);
        }
        a.push(d), u = !1;
      }
      e.push(a);
    }
    this.addBodyRows(e, t, r.rows, i + 1);
  }
  renderTable(e) {
    const t = [], r = [];
    for (const i of e) {
      const s = [], o = [];
      for (const a of i)
        o.push(this.getCellValue(a, r, s)), s.push(a);
      t.push(this.rowSeparator + o.join(this.rowSeparator) + this.rowSeparator), r.push(...s);
    }
    return t;
  }
  getCellValue(e, t, r) {
    return r.includes(e) ? "" : t.includes(e) ? e.getEmptyValue() : e.getValue();
  }
  calculateLength(e) {
    const t = e[0];
    for (const r of t)
      r.calculateMaxLength(), r.calculateLength();
  }
}
class cA {
  format(e, t) {
    let r = "";
    t.isFirst && t.level > 0 && (r += ".".repeat(t.level));
    const i = ye.getCheckboxString(
      e.value,
      e.hasCheckbox,
      "Авто",
      e.valueCheckbox,
      "Право"
    );
    return r = " " + r + i + " ", [r];
  }
}
class uu {
  constructor() {
    c(this, "groupSymbol", fr.LABEL);
  }
  format(e) {
    const t = ["Заголовок"];
    ((e.properties.get("ГоризонтальноеПоложение") ?? "Лево") === "Лево" || e.items.length === 0) && t.push("ГоризонтальноеПоложение");
    let i = e.properties.get("Заголовок") ?? "";
    e.type === "ГруппаКолонокТаблицы" && (i = `${this.groupSymbol} ${i} ${this.groupSymbol}`);
    const o = new Xn().format(e, { excludeProperties: t });
    return i += o.join(""), i = ` ${i} `, [i];
  }
}
class lA {
  format(e) {
    const t = ss.LABEL, r = " " + t + " ", s = ce.getPropertiesFormatter().formatSingleLine(e);
    let o = [];
    if (o.push(...s), e.items.length === 0)
      return o.push(t), o;
    let a = [], u = !0;
    for (const h of e.items)
      a.push(ce.getFormatter(h).format(h, { addIndent: u })), u = !1;
    let l = a.join(r);
    return e.items.length === 1 && (l += " " + t), o.push(l), o;
  }
}
class hA {
  format(e) {
    const t = [];
    for (const r of e.items) {
      const i = ce.getFormatter(r).format(r);
      t.push(...i);
    }
    return t.forEach((r, i) => {
      t[i] = js.call(r, "");
    }), t;
  }
}
class ce {
  static initialize() {
    this.registerFormatter(Mt, WT), this.registerFormatter(gn, WC), this.registerFormatter(Fi, YC), this.registerFormatter(tr, KC), this.registerFormatter(nr, VC), this.registerFormatter(Zn, zC), this.registerFormatter(Jn, qC), this.registerFormatter(sr, QC), this.registerFormatter(ir, XC), this.registerFormatter(er, tA), this.registerFormatter(wn, nA), this.registerFormatter(yn, rA), this.registerFormatter(Ue, uA), this.registerFormatter(kt, uu), this.registerFormatter(Ft, uu), this.registerFormatter(Qe, cA), this.registerFormatter(rr, lA), this.registerFormatter(Yr, hA);
  }
  static registerFormatter(e, t) {
    this.formatters.set(e, t);
  }
  static getFormatter(e) {
    const t = this.formatters.get(e.constructor);
    if (!t)
      throw new Error(`Formatter for ${e.constructor.name} not found`);
    return new t();
  }
  static getPropertiesFormatter() {
    return new Xn();
  }
}
c(ce, "formatters", /* @__PURE__ */ new Map());
ce.initialize();
class os extends $T {
  constructor() {
    super(Nc);
    // #region form
    c(this, "editorContainer", this.RULE("editorContainer", () => {
      let t = !1;
      this.MANY({
        GATE: () => !t,
        DEF: () => {
          this.OR([
            {
              IGNORE_AMBIGUITIES: !0,
              ALT: () => {
                t = !0, this.CONSUME3(vt);
              }
            },
            {
              ALT: () => {
                this.SUBRULE(this.row);
              }
            }
          ]);
        }
      });
    }));
    c(this, "form", this.RULE("form", () => {
      let t = !0, r = !1;
      this.MANY({
        GATE: () => !r,
        DEF: () => {
          this.OR([
            {
              IGNORE_AMBIGUITIES: !0,
              ALT: () => {
                r = !0, this.CONSUME3(vt);
              }
            },
            {
              GATE: () => t,
              ALT: () => {
                this.SUBRULE1(this.formHeader), t = !1;
              }
            },
            {
              ALT: () => {
                this.SUBRULE(this.row), t = !1;
              }
            }
          ]);
        }
      });
    }));
    c(this, "formHeader", this.RULE("formHeader", () => {
      this.CONSUME1($n), this.MANY(() => {
        this.CONSUME2(go);
      }), this.CONSUME3($n), this.OPTION1(() => {
        this.SUBRULE(this.properties);
      }), this.SUBRULE(this.EOL);
    }));
    c(this, "row", this.RULE("row", () => {
      this.binaryExpression(this.column, rs), this.SUBRULE(this.EOL);
    }));
    c(this, "column", this.RULE("column", () => {
      this.SUBRULE(this.indents), this.choice(
        1,
        () => {
          this.SUBRULE(this.horizontalGroup);
        },
        () => {
          this.SUBRULE(this.pageHeader);
        },
        () => {
          this.SUBRULE(this.inline);
        }
      );
    }));
    c(this, "indents", this.RULE("indents", () => {
      this.MANY(() => {
        this.CONSUME(vo);
      });
    }));
    c(this, "EOL", this.RULE("EOL", () => {
      this.OPTION({
        GATE: () => this.LA(1).tokenType != vt,
        DEF: () => {
          this.MANY(() => {
            this.CONSUME(Oo);
          });
        }
      });
    }));
    // #endregion
    // #region page
    c(this, "pageHeader", this.RULE("pageHeader", () => {
      this.CONSUME(is), this.MANY(() => {
        this.CONSUME(cr);
      }), this.OPTION1(() => {
        this.SUBRULE(this.properties);
      });
    }));
    // #endregion
    // #region group
    c(this, "horizontalGroup", this.RULE("horizontalGroup", () => {
      this.AT_LEAST_ONE(() => {
        this.SUBRULE(this.verticalGroupHeader);
      });
    }));
    c(this, "verticalGroupHeader", this.RULE("verticalGroupHeader", () => {
      this.CONSUME(ni), this.MANY(() => {
        this.CONSUME(ur);
      }), this.OPTION1(() => {
        this.SUBRULE(this.properties);
      });
    }));
    // #endregion
    // #region inline
    c(this, "inline", this.RULE("inline", () => {
      this.binaryExpression(this.inlineItem, ss);
    }));
    c(this, "inlineItem", this.RULE("inlineItem", () => {
      this.MANY(() => {
        this.CONSUME(lr);
      });
    }));
    // #endregion
    // #region fields
    c(this, "fields", this.RULE("fields", () => {
      this.MANY(() => {
        this.SUBRULE(this.field);
      });
    }));
    c(this, "field", this.RULE("field", () => {
      this.choice(
        1,
        () => {
          this.SUBRULE(this.propertyLine);
        },
        () => {
          this.SUBRULE(this.labelField);
        },
        () => {
          this.SUBRULE(this.inputField);
        },
        () => {
          this.SUBRULE(this.checkboxLeftField);
        },
        () => {
          this.SUBRULE(this.checkboxRightField);
        },
        () => {
          this.SUBRULE(this.radioButtonField);
        },
        () => {
          this.SUBRULE(this.commandBar);
        },
        () => {
          this.SUBRULE(this.table);
        }
      );
    }));
    // #endregion
    // #region commandBar
    c(this, "commandBar", this.RULE("commandBar", () => {
      this.CONSUME(Lo), this.aligment("left"), this.CONSUME1(zn), this.binaryExpression(this.buttonGroup, Co), this.MANY2(() => {
        this.SUBRULE(this.commandBarLine);
      }), this.OPTION4(() => {
        this.CONSUME3(Gr);
      }), this.OPTION5(() => {
        this.SUBRULE3(this.properties);
      }), this.aligment("right");
    }));
    c(this, "buttonGroup", this.RULE("buttonGroup", () => {
      this.binaryExpression(this.button, en);
    }));
    c(this, "button", this.RULE("button", () => {
      this.OPTION1(() => {
        this.CONSUME1(Cn, { LABEL: "leftPicture" });
      }), this.MANY(() => {
        this.CONSUME(an);
      }), this.OPTION2(() => {
        this.CONSUME2(Cn, { LABEL: "rightPicture" });
      }), this.OPTION(() => {
        this.SUBRULE(this.properties);
      });
    }));
    c(this, "commandBarLine", this.RULE("commandBarLine", () => {
      this.skipField(), this.OPTION(() => {
        this.CONSUME(Br);
      }), this.choice(
        2,
        () => {
          this.CONSUME(fr, { LABEL: "commandBarSeparator" });
        },
        () => {
          this.SUBRULE(this.button);
        }
      );
    }));
    // #endregion
    // #region labelField
    c(this, "labelField", this.RULE("labelField", () => {
      this.CONSUME(Gn), this.aligment("left"), this.MANY1(() => {
        this.CONSUME(Jr);
      }), this.OPTION2(() => {
        this.SUBRULE(this.properties);
      }), this.aligment("right");
    }));
    // #endregion
    // #region inputField
    c(this, "inputField", this.RULE("inputField", () => {
      this.CONSUME(No), this.aligment("left"), this.MANY1(() => {
        this.CONSUME(mo);
      }), this.CONSUME(qt), this.MANY2(() => {
        this.CONSUME(hr);
      }), this.OPTION1(() => {
        this.CONSUME(pn), this.MANY3(() => {
          this.CONSUME(ei);
        });
      }), this.OPTION2(() => {
        this.SUBRULE(this.properties);
      }), this.aligment("right"), this.MANY({
        GATE: () => this.LA(1).tokenType == Gn && this.LA(2).tokenType == pn,
        DEF: () => {
          this.SUBRULE(this.inputFieldMultiline);
        }
      });
    }));
    c(this, "inputFieldMultiline", this.RULE("inputFieldMultiline", () => {
      this.CONSUME(Gn), this.AT_LEAST_ONE(() => {
        this.CONSUME2(pn);
      });
    }));
    // #endregion
    // #region checkboxField
    c(this, "checkboxLeftField", this.RULE("checkboxLeftField", () => {
      this.CONSUME(Ro), this.aligment("left"), this.choice(
        1,
        () => {
          this.CONSUME(Un);
        },
        () => {
          this.CONSUME(Bn);
        },
        () => {
          this.CONSUME(Dr);
        },
        () => {
          this.CONSUME(Ur);
        }
      ), this.MANY(() => {
        this.CONSUME(ot);
      }), this.OPTION(() => {
        this.SUBRULE(this.properties);
      }), this.aligment("right");
    }));
    c(this, "checkboxRightField", this.RULE("checkboxRightField", () => {
      this.CONSUME(xo), this.aligment("left"), this.MANY1(() => {
        this.CONSUME(ot);
      }), this.choice(
        1,
        () => {
          this.CONSUME(Un);
        },
        () => {
          this.CONSUME(Bn);
        },
        () => {
          this.CONSUME(Dr);
        },
        () => {
          this.CONSUME(Ur);
        }
      ), this.OPTION3(() => {
        this.SUBRULE(this.properties);
      }), this.aligment("right");
    }));
    // #endregion
    // #region radioButtonField
    c(this, "radioButtonField", this.RULE("radioButtonField", () => {
      this.CONSUME(So), this.aligment("left"), this.OPTION1(() => {
        this.MANY1(() => {
          this.CONSUME(on);
        }), this.CONSUME(qt);
      }), this.AT_LEAST_ONE(() => {
        this.SUBRULE(this.radioButtonItem);
      }), this.OPTION2(() => {
        this.SUBRULE(this.properties);
      }), this.aligment("right");
    }));
    c(this, "radioButtonItem", this.RULE("radioButtonItem", () => {
      this.choice(
        1,
        () => {
          this.CONSUME(To);
        },
        () => {
          this.CONSUME(Eo);
        }
      ), this.MANY(() => {
        this.CONSUME(jt);
      });
    }));
    // #endregion
    // #region table
    c(this, "table", this.RULE("table", () => {
      this.AT_LEAST_ONE(() => {
        this.SUBRULE(this.tableLine);
      });
    }));
    c(this, "tableLine", this.RULE("tableLine", () => {
      this.CONSUME(Po), this.binaryExpression(this.tableCell, en);
    }));
    c(this, "tableCell", this.RULE("tableCell", () => {
      this.choice(
        1,
        () => {
          this.SUBRULE(this.tableSeparatorCell);
        },
        () => {
          this.SUBRULE(this.tableDataCell);
        }
      );
    }));
    c(this, "tableSeparatorCell", this.RULE("tableSeparatorCell", () => {
      this.OPTION1(() => {
        this.CONSUME1(qt, { LABEL: "leftColon" });
      }), this.CONSUME($n), this.OPTION2(() => {
        this.CONSUME2(qt, { LABEL: "rightColon" });
      });
    }));
    c(this, "tableDataCell", this.RULE("tableDataCell", () => {
      this.OPTION1(() => {
        this.CONSUME(Br);
      }), this.OPTION2(() => {
        this.choice(
          1,
          () => {
            this.CONSUME(Un);
          },
          () => {
            this.CONSUME(Bn);
          }
        );
      }), this.OPTION3(() => {
        this.CONSUME(_n), this.MANY(() => {
          this.CONSUME(ts, { LABEL: "TableCell" });
        });
      }), this.OPTION4(() => {
        this.SUBRULE(this.properties);
      });
    }));
    // #endregion
    // #region properties
    c(this, "propertyLine", this.RULE("propertyLine", () => {
      this.CONSUME(_o), this.SUBRULE(this.properties);
    }));
    c(this, "properties", this.RULE("properties", () => {
      this.CONSUME($r), this.binaryExpression(this.property, wo), this.OPTION2(() => {
        this.CONSUME(ns);
      });
    }));
    c(this, "property", this.RULE("property", () => {
      this.MANY1(() => {
        this.CONSUME(ti);
      }), this.OPTION2(() => {
        this.CONSUME(Io);
      }), this.SUBRULE(this.propertyValues);
    }));
    c(this, "propertyValues", this.RULE("propertyValues", () => {
      this.binaryExpression(this.propertyValue, Pi);
    }));
    c(this, "propertyValue", this.RULE("propertyValue", () => {
      this.MANY1(() => {
        this.CONSUME(xn);
      }), this.OPTION1(() => {
        this.CONSUME(Ao), this.binaryExpression(this.propertyValueOption, Pi), this.CONSUME(bo);
      });
    }));
    c(this, "propertyValueOption", this.RULE("propertyValueOption", () => {
      this.MANY1(() => {
        this.CONSUME(dr);
      });
    }));
    this.performSelfAnalysis();
  }
  parseForm() {
    return this.form();
  }
  parseGroupEditorContainer() {
    return this.editorContainer();
  }
  parseTypeDescription() {
    return this.propertyValues();
  }
  parseFields(t) {
    return t.length ? (this.input = t, this.fields().children.field) : [];
  }
  skipField() {
    let t = Rc.map((r) => () => {
      this.CONSUME(r);
    });
    this.choice(1, ...t);
  }
  // #endregion
  // #region etc
  aligment(t) {
    let r = t === "left" ? 6 : 8, i = r + 1, s = i + 1;
    this.or(r, [
      {
        ALT: () => {
          this.consume(i, Kn, { LABEL: `${t}ArrowLeft` });
        }
      },
      {
        ALT: () => {
          this.consume(s, Vn, { LABEL: `${t}ArrowRight` });
        }
      },
      { ALT: BT }
    ]);
  }
  // https://github.com/bia-technologies/yaxunit-editor
  choice(t = 1, ...r) {
    const i = r.map((s) => ({ ALT: s }));
    this.or(t, i);
  }
  // https://github.com/bia-technologies/yaxunit-editor
  binaryExpression(t, r) {
    this.SUBRULE1(t), this.MANY(() => {
      this.CONSUME(r), this.SUBRULE2(t);
    });
  }
  // #endregion
}
class Yc {
  constructor(e, t, r) {
    c(this, "hierarchy", []);
    c(this, "defaultParent");
    c(this, "collectionField");
    c(this, "afterAdd");
    this.defaultParent = t, this.collectionField = e, this.afterAdd = r;
  }
  set(e, t) {
    let r = t - 1;
    if (r >= this.hierarchy.length && (r = this.hierarchy.length - 1), r == -1) {
      const s = this.defaultParent(e);
      this.hierarchy = [s], this.afterAdd && this.afterAdd(void 0, s);
      return;
    }
    const i = this.hierarchy[r];
    i[this.collectionField].push(e), this.afterAdd && this.afterAdd(i, e), this.hierarchy = this.hierarchy.slice(0, r + 1), this.hierarchy.push(e);
  }
}
class dA {
  constructor(e) {
    c(this, "hierarchy");
    c(this, "rootButtons", {});
    c(this, "defaultGroup");
    c(this, "commandBar");
    this.defaultGroup = e, this.commandBar = e, this.hierarchy = new Yc(
      "items",
      (t) => this.getDefaultParent(t),
      (t, r) => this.afterAddCallback(t, r)
    );
  }
  addButtonGroups(e) {
    if (e.forEach((t) => {
      this.addRootButtons(!1, ...t.items);
    }), e.length != 0) {
      if (e.length == 1) {
        this.defaultGroup.add(q.Items, e[0].items);
        return;
      }
      this.commandBar.items.push(...e), this.defaultGroup = e[e.length - 1];
    }
  }
  addButton(e, t) {
    this.hierarchy.set(e, t);
  }
  getCreateRootButton(e) {
    const t = this.getKey(e);
    let r = this.getByKey(t);
    return r || (this.addRootButtons(!0, e), r = e), r;
  }
  addRootButtons(e, ...t) {
    t.forEach((r) => {
      const i = this.getKey(r);
      this.setKey(r, i), e && this.defaultGroup.items.push(r);
    });
  }
  getKey(e) {
    let t = e.getProperty("Заголовок"), r = e.getProperty("Картинка");
    return !t && !r || (t = t?.toLowerCase() ?? "", r = r?.toLowerCase() ?? "", !t && !r) ? "" : t || t + "@" + r;
  }
  getByKey(e) {
    return this.rootButtons[e];
  }
  setKey(e, t) {
    this.rootButtons[t] = e;
  }
  getDefaultParent(e) {
    return this.getCreateRootButton(e);
  }
  afterAddCallback(e, t) {
    e && e instanceof wn && e.switchToSubmenu();
  }
}
class fA {
  constructor(e) {
    c(this, "map", []);
    c(this, "columns", []);
    c(this, "table");
    c(this, "currentRow", []);
    c(this, "currentRowIndex", 0);
    c(this, "currentColumnIndex", 0);
    c(this, "isShortLeft", !1);
    c(this, "isFirstColumn", !0);
    this.table = e;
  }
  addElement(e) {
    this.checkShortLeft(e);
    const t = this.isShortLeft && this.onFirstColumn() && this.isEmpty(e);
    this.isFirstColumn = !1, !t && (this.currentRow.push(e), e instanceof kt && !this.columns.includes(e) && this.columns.push(e), this.nextColumn());
  }
  rollHeaderRow() {
    this.currentRowIndex++, this.currentRowIndex >= this.map.length && (this.currentRowIndex = 0), this.resetColumnsCounter();
  }
  resetColumnsCounter() {
    this.currentRow = [], this.currentColumnIndex = 0, this.isFirstColumn = !0;
  }
  getLastRowColumn() {
    return this.map[this.map.length - 1][this.currentColumnIndex];
  }
  getCurrentColumn() {
    return this.map[this.currentRowIndex][this.currentColumnIndex];
  }
  onFirstRow() {
    return this.currentRowIndex == 0;
  }
  onFirstColumn() {
    return this.isFirstColumn;
  }
  nextColumn() {
    this.isFirstColumn = !1, this.currentColumnIndex++;
  }
  isSkipableColumn() {
    return this.isShortLeft && this.currentColumnIndex == 0;
  }
  checkShortLeft(e) {
    this.isShortLeft || this.onFirstRow() && this.onFirstColumn() && this.isEmpty(e) && (this.isShortLeft = !0);
  }
  getColumns() {
    return this.columns;
  }
  addRow() {
    this.map.push(this.currentRow), this.currentRowIndex++, this.resetColumnsCounter();
  }
  getRowsCount() {
    return this.map.length;
  }
  done() {
    let e = !1;
    if (this.map.length == 1 && (e = this.map[0].every((r) => r instanceof Fn)), this.map.length == 0 || e) {
      const r = new kt();
      r.table = this.table, this.map = [], this.columns = [], this.map.push([r]), this.columns.push(r);
    }
    let t = Array(this.map[0].length);
    for (let r = 0; r < this.map.length; r++)
      this.fillRow(r, t), t = this.map[r];
    this.collapse(), this.currentRowIndex = 0, this.currentColumnIndex = 0;
  }
  fillAbove(e, t, r) {
    var i;
    for (let s = t; s >= 0; s--)
      (i = this.map)[s] ?? (i[s] = []), this.map[s][r] = e;
  }
  isEmpty(e) {
    return e instanceof Fn;
  }
  isTableColumnGroupElement(e) {
    return e instanceof Ft;
  }
  addChild(e, t) {
    if (this.isEmpty(e))
      return;
    let r = e instanceof Ue ? q.Columns : q.Items;
    e.add(r, [t]);
  }
  fillRow(e, t) {
    let r = this.map[e], i = this.table, s = new Fn();
    for (let o = 0; o < this.map[e].length; o++) {
      const a = r[o];
      if (o >= t.length) {
        this.fillAbove(a, e, o), s = a, i = a, this.addChild(this.table, a);
        continue;
      }
      const u = t[o] ?? this.table;
      if (!this.isEmpty(a)) {
        s = a, i = u, this.addChild(u, a);
        continue;
      }
      if (u == i) {
        r[o] = s;
        continue;
      }
      r[o] = u, s = u, i = u;
    }
  }
  collapse() {
    if (this.map.length <= 1)
      return;
    let e = this.map[this.map.length - 1];
    const t = [e], r = e.length;
    for (let i = this.getRowsCount() - 2; i >= 0; i--) {
      const s = this.map[i];
      let o = !0;
      for (let a = 0; a < r; a++) {
        let u = e[a], l = s[a];
        if (this.isTableColumnGroupElement(l)) {
          s[a] = u;
          continue;
        }
        u != l && (o = !1);
      }
      o || t.unshift(s);
    }
    this.map = t;
  }
}
class pA {
  constructor(e, t) {
    c(this, "hierarchy");
    c(this, "currentRow", new Lr());
    c(this, "table");
    c(this, "headerMap");
    c(this, "headerCells", /* @__PURE__ */ new Map());
    c(this, "currentLevel", 0);
    this.table = e, this.headerMap = t, this.hierarchy = new Yc("rows", (r) => this.getDefaultParent(r));
  }
  addRow() {
    this.headerMap.rollHeaderRow(), this.headerMap.onFirstRow() && (this.hierarchy.set(this.currentRow, this.currentLevel), this.currentRow = new Lr()), this.currentLevel && (this.table.type = "Дерево", this.table.typeDescription.types = ["ДеревоЗначений"]);
  }
  addElement(e, t) {
    const r = !e.hasCheckbox && e.value.trim() == "";
    if (this.headerMap.isSkipableColumn() && r) return;
    if (r) {
      this.headerMap.nextColumn();
      return;
    }
    this.headerMap.onFirstColumn() && (this.currentLevel = t);
    const i = this.headerMap.getCurrentColumn();
    i && (e.hasCheckbox && (i.hasCheckbox = !0), (e.value || !e.hasCheckbox) && (i.hasValue = !0), this.currentRow.items.set(i, e), this.headerMap.nextColumn());
  }
  getHeaderCells() {
    return this.headerCells;
  }
  initializeHeaderCellsMap() {
    let e = this.headerMap.getColumns();
    for (let t of e)
      this.headerCells.set(t, []);
    this.headerMap.resetColumnsCounter();
  }
  getDefaultParent(e) {
    return this.table.add(q.Rows, [e]), e;
  }
}
class Kc {
  static getTypeByContent(e) {
    const t = new ge();
    if (!e)
      return t.types.push("Строка"), t;
    if (this.isNumber(e))
      return t.types.push("Число"), t.digits = 15, t.fractionDigits = this.getNumberPrecision(e), t;
    const r = this.getDateFractions(e);
    return r ? (t.types.push("Дата"), t.dateFractions = r, t) : (t.types.push("Строка"), t);
  }
  static isNumber(e) {
    return e = e.trim(), e = e.replace(",", "."), !isNaN(e);
  }
  /**
   * Determines the precision of a number by counting decimal places.
   * @param value - String representation of the number.
   * @returns Number of decimal places.
   */
  static getNumberPrecision(e) {
    e = e.replace(",", ".");
    const t = e.split(".");
    return t.length === 1 ? 0 : t[1].length;
  }
  static getDateFractions(e) {
    const t = [
      { format: "dd.MM.yyyy HH:mm:ss", type: De.DateTime },
      { format: "dd.MM.yyyy HH:mm", type: De.DateTime },
      { format: "dd.MM.yyyy", type: De.Date },
      { format: "dd.MM.yy", type: De.Date },
      { format: "HH:mm:ss", type: De.Time },
      { format: "HH:mm", type: De.Time },
      { format: "H:mm:ss", type: De.Time },
      { format: "H:mm", type: De.Time }
    ];
    for (const { format: r, type: i } of t) {
      const s = HC(e, r, /* @__PURE__ */ new Date());
      if (Mc(s))
        return i;
    }
  }
}
var Ds = /* @__PURE__ */ ((n) => (n[n.Header = 0] = "Header", n[n.Separator = 1] = "Separator", n[n.Row = 2] = "Row", n))(Ds || {});
class mA {
  constructor(e) {
    c(this, "tableElement");
    c(this, "headerMap");
    c(this, "rowMap");
    // private columnIndex: number = 0
    c(this, "currentRowType", 0);
    this.tableElement = e, this.headerMap = new fA(e), this.rowMap = new pA(e, this.headerMap);
  }
  getTableElement() {
    return this.tableElement;
  }
  nextRow() {
    if (this.currentRowType == 0) {
      this.headerMap.addRow();
      return;
    }
    if (this.currentRowType == 1) {
      this.rowMap.initializeHeaderCellsMap();
      return;
    }
    this.rowMap.addRow();
  }
  addHeaderElement(e) {
    this.headerMap.addElement(e);
  }
  addSeparator(e) {
    const t = this.isEmptyNode(e);
    if (this.headerMap.isSkipableColumn() && t) return;
    const r = this.headerMap.getLastRowColumn();
    return this.headerMap.nextColumn(), r;
  }
  addRowElement(e, t) {
    this.rowMap.addElement(e, t);
  }
  getRowType() {
    return this.currentRowType;
  }
  defineRowType(e) {
    if (this.currentRowType == 2) {
      this.currentRowType = 2;
      return;
    }
    if (this.currentRowType == 1) {
      this.currentRowType = 2;
      return;
    }
    this.isSeparatorRow(e) && (this.currentRowType = 1, this.doneHeader());
  }
  isEmptyNode(e) {
    return !this.isSeparatorNode(e) && !this.isCellNode(e);
  }
  defineColumnsTypeDescription() {
    const e = this.rowMap.getHeaderCells();
    for (let t of e)
      this.defineColumnTypeDescription(t);
  }
  defineColumnTypeDescription(e) {
    let t = e[0];
    if (!t.typeDescription.isEmpty())
      return;
    let r;
    for (let i of e[1]) {
      if (i.isEmpty())
        continue;
      let s = Kc.getTypeByContent(i.value);
      if (s.types[0].toLowerCase() === "строка") {
        r = void 0;
        break;
      }
      if (r = this.updateTypeDescription(r, s), r === void 0)
        break;
    }
    t.typeDescription = r ?? new ge("Строка");
  }
  updateTypeDescription(e, t) {
    let r = t.types[0].toLowerCase();
    if (e === void 0)
      return t;
    if (e.types[0].toLowerCase() == r)
      return r === "число" && (e.digits = Math.max(e.digits, t.digits), e.fractionDigits = Math.max(
        e.fractionDigits,
        t.fractionDigits
      )), r === "дата" && e.dateFractions != t.dateFractions && (e.dateFractions = De.DateTime), e;
  }
  isSeparatorRow(e) {
    let t = !0;
    for (const r of e)
      if (!this.isEmptyNode(r.children)) {
        if (this.isSeparatorNode(r.children)) {
          t = !1;
          continue;
        }
        return !1;
      }
    return !t;
  }
  isSeparatorNode(e) {
    return e.tableSeparatorCell !== void 0;
  }
  isCellNode(e) {
    let t = e.tableDataCell;
    if (t == null)
      return !1;
    let r = t[0];
    return Object.values(r.children).length > 0;
  }
  doneHeader() {
    this.headerMap.done();
  }
}
var gA = "".trimStart || function() {
  return this.replace(/^[\s\uFEFF\xA0]+/, "");
}, K = /* @__PURE__ */ ((n) => (n[n.FormHeader = 0] = "FormHeader", n[n.VerticalGroupHeader = 1] = "VerticalGroupHeader", n[n.PageHeader = 2] = "PageHeader", n[n.Properties = 3] = "Properties", n[n.Checkbox = 4] = "Checkbox", n[n.LableHeader = 5] = "LableHeader", n[n.InputHeader = 6] = "InputHeader", n[n.InputValue = 7] = "InputValue", n[n.InputMultiline = 8] = "InputMultiline", n[n.CommandBarSeparator = 9] = "CommandBarSeparator", n[n.Button = 10] = "Button", n[n.LineButton = 11] = "LineButton", n[n.TableCell = 12] = "TableCell", n[n.TableSeparator = 13] = "TableSeparator", n[n.TableColumn = 14] = "TableColumn", n[n.RadioButton = 15] = "RadioButton", n))(K || {});
class yA {
  constructor(e, t) {
    c(this, "startLine", 0);
    c(this, "startColumn", Number.MAX_SAFE_INTEGER);
    c(this, "endColumn", 0);
    // без начальных и конечных пробелов
    c(this, "startColumnPayload", Number.MAX_SAFE_INTEGER);
    c(this, "endColumnPayload", 0);
    c(this, "element");
    c(this, "type");
    this.type = e, this.element = t;
  }
}
class Uo {
  constructor() {
    c(this, "rows", []);
    c(this, "linkTokens", []);
    c(this, "decorationOptions", {
      7: { inlineClassName: "edit-input-value-decoration" },
      10: { inlineClassName: "edit-button-decoration" },
      1: { inlineClassName: "edit-group-header-decoration" },
      2: { inlineClassName: "edit-page-header-decoration" },
      3: { inlineClassName: "edit-properties-decoration" }
    });
  }
  reset() {
    this.rows = [];
  }
  add(e, t, r, i = []) {
    !t || t.length === 0 || this.addTokens(t, e, r, i);
  }
  prepare() {
    this.linkTokens = [];
    for (const e of this.rows)
      !e || e.length === 0 || (this.sortTokens(e), e[0].startColumn > 1 && (e[0].startColumn = 1), this.concatTokens(e), this.fillLinkTokens(e));
  }
  getDecorations() {
    const e = [];
    for (const t of this.rows)
      if (t)
        for (const r of t) {
          const i = this.decorationOptions[r.type];
          if (!i)
            continue;
          const s = {
            options: i,
            range: {
              startLineNumber: r.startLine,
              startColumn: r.startColumnPayload,
              endLineNumber: r.startLine,
              endColumn: r.endColumnPayload
            }
          };
          e.push(s);
        }
    return e;
  }
  getLinks() {
    return {
      links: this.linkTokens.map((e) => ({
        tooltip: "Редактировать группу",
        range: {
          startLineNumber: e.startLine,
          startColumn: e.startColumnPayload,
          endLineNumber: e.startLine,
          endColumn: e.endColumnPayload
        }
      }))
    };
  }
  getAtPosition(e, t) {
    return this.rows[e - 1]?.find((r) => r.startColumn <= t && r.endColumn >= t);
  }
  sortTokens(e) {
    e.sort((t, r) => t.startColumn - r.startColumn);
  }
  concatTokens(e) {
    let t = 1;
    for (; t < e.length; ) {
      const r = e[t - 1], i = e[t];
      if (r.element === i.element && r.type === i.type) {
        r.endColumn = i.endColumn, r.endColumnPayload = i.endColumnPayload, e.splice(t, 1);
        continue;
      }
      i.startColumn > r.endColumn + 1 && (r.endColumn = i.startColumn - 1), t++;
    }
  }
  fillLinkTokens(e) {
    for (const t of e)
      t.type === 1 && this.linkTokens.push(t);
  }
  addTokens(e, t, r, i = []) {
    for (let s of e) {
      if (s.children) {
        for (const [o, a] of Object.entries(s.children))
          i.includes(o) || this.addTokens(a, t, r);
        continue;
      }
      this.addToken(t, r, s);
    }
  }
  addToken(e, t, r) {
    const i = new yA(e, t);
    i.startLine = r.startLine ?? 0, i.startColumn = r.startColumn ?? 0, i.endColumn = r.endColumn ?? 0;
    const s = r.image, o = s.length - gA.call(s, "").length, a = s.length - js.call(s, "").length;
    i.startColumnPayload = i.startColumn + o, i.endColumnPayload = i.endColumn - a + 1, this.rows[i.startLine - 1] || (this.rows[i.startLine - 1] = []), this.rows[i.startLine - 1].push(i);
  }
}
class kn {
  /**
   * Посещает все узлы в массиве CST элементов
   */
  static visitAll(e, t, r) {
    return t ? t.map((i) => e.visit(i, r)) : [];
  }
  /**
   * Объединяет токены в строку
   */
  static joinTokens(e) {
    if (e !== void 0)
      return e.map((t) => t.image).join("").trim();
  }
}
class Vc {
  static visit(e) {
    const t = new ge();
    t.auto = !1;
    for (let r of e) {
      let i = r.value, { type: s, kind: o } = this.processType(i), a = this.getAliase(s);
      if (!a || o && (o = Hr.clean(o), o === ""))
        continue;
      const u = o ? `${a}.${o}` : a;
      t.types.push(u);
      const l = this.getTypeProcessor(s);
      l && l(t, r);
    }
    return t;
  }
  static processType(e) {
    const t = e.split(".");
    if (t.length === 2) {
      const r = t[0], i = t[1];
      return { type: r, kind: i };
    }
    return { type: e, kind: void 0 };
  }
  static getTypeProcessor(e) {
    return {
      Число: (r, i) => this.processNumberType(r, i),
      Строка: (r, i) => this.processStringType(r, i),
      Дата: (r, i) => this.processDateType(r, i)
    }[e];
  }
  static processNumberType(e, t) {
    let r = t.options;
    r && r.length > 0 && (e.digits = parseInt(r[0])), r && r.length > 1 && (e.fractionDigits = parseInt(r[1]));
  }
  static processStringType(e, t) {
    let r = t.options;
    r && r.length > 0 && (e.length = parseInt(r[0]));
  }
  static processDateType(e, t) {
    let r = t.options;
    r && r.length > 0 && (e.dateFractions = r[0]);
  }
  static getAliase(e) {
    return {
      справочник: "Справочник",
      справочники: "Справочник",
      спр: "Справочник",
      документ: "Документ",
      документы: "Документ",
      док: "Документ",
      перечисление: "Перечисление",
      перечисления: "Перечисление",
      переч: "Перечисление",
      число: "Число",
      строка: "Строка",
      дата: "Дата",
      булево: "Булево"
    }[e.toLowerCase()];
  }
}
const TA = new os().getBaseCstVisitorConstructor();
class EA extends TA {
  constructor(t, ...r) {
    super(r);
    c(this, "semanticTokensManager", new Uo());
    this.semanticTokensManager = t;
  }
  // #region form
  editorContainer(t) {
    const r = new Yr();
    return r.add(q.Items, this.visitAll(t.Items)), this.semanticTokensManager.prepare(), r;
  }
  form(t) {
    const r = new Mt();
    return r.add(q.Items, this.visitAll(t.Items)), this.visit(t.formHeader, { element: r }), this.semanticTokensManager.add(K.FormHeader, t.formHeader, r, ["properties"]), this.semanticTokensManager.prepare(), r;
  }
  formHeader(t, r) {
    let i = this.joinTokens(t.HeaderText);
    i && this.setProperty(r.element, "Заголовок", i), this.visit(t.properties, { element: r.element }), this.semanticTokensManager.add(K.Properties, t.properties, r.element);
  }
  // #endregion
  // #region pages
  pages(t) {
    const r = new sr();
    return this.visit(t.properties, { element: r }), r.add(q.Items, this.visitAll(t.Items)), r;
  }
  page(t) {
    const r = new ir(), i = t.PageHeader[0];
    let s = this.joinTokens(i.children.PageHeaderText);
    this.setProperty(r, "Заголовок", s), this.visit(i.children.properties, { element: r }), r.add(q.Items, this.visitAll(t.Items));
    let o = [...i.children.PageHeaderText ?? [], ...i.children.Slash ?? []];
    return this.semanticTokensManager.add(K.PageHeader, o, r), this.semanticTokensManager.add(K.Properties, i.children.properties, r), r;
  }
  // #endregion
  // #region groups
  horizontalGroup(t) {
    const r = new tr();
    return this.visit(t.properties, { element: r }), r.add(q.Items, this.visitAll(t.Items)), r;
  }
  verticalGroup(t) {
    const r = new nr(), i = t.GroupHeader[0];
    let s = this.joinTokens(i.children.GroupHeaderText);
    this.setProperty(r, "Заголовок", s), this.setGroupDisplayAndBehavior(r, i), this.visit(i.children.properties, { element: r }), r.add(q.Items, this.visitAll(t.Items));
    let o = [...i.children.GroupHeaderText ?? [], ...i.children.Hash ?? []];
    return this.semanticTokensManager.add(K.VerticalGroupHeader, o, r), this.semanticTokensManager.add(K.Properties, i.children.properties, r), r;
  }
  setGroupDisplayAndBehavior(t, r) {
    const s = this.joinTokens(r.children.Hash)?.length ?? 1;
    let o, a;
    s === 2 ? o = "СлабоеВыделение" : s === 3 ? o = "ОбычноеВыделение" : s === 4 ? o = "СильноеВыделение" : s === 5 ? (o = "ОбычноеВыделение", a = "Свертываемая") : s === 6 && (o = "ОбычноеВыделение", a = "Всплывающая"), o && this.setProperty(t, "Отображение", o), a && this.setProperty(t, "Поведение", a);
  }
  oneLineGroup(t) {
    const r = new rr();
    return this.visit(t.properties, { element: r }), r.add(q.Items, this.visitAll(t.Items)), this.semanticTokensManager.add(K.Properties, t.properties, r), r;
  }
  // #endregion
  // #region field
  field(t) {
    const r = Object.keys(t)[0], i = t[r];
    return this.visit(i);
  }
  // #endregion
  // #region labelField
  labelField(t) {
    const r = new Fi();
    this.setAligment(t, r);
    let i = this.joinTokens(t.LabelContent);
    return this.setProperty(r, "Заголовок", i), this.visit(t.properties, { element: r }), this.semanticTokensManager.add(K.LableHeader, t.LabelContent, r), this.semanticTokensManager.add(K.Properties, t.properties, r), r;
  }
  // #endregion
  // #region inputField
  inputField(t) {
    const r = new gn();
    this.setAligment(t, r);
    let i = this.joinTokens(t.InputHeader);
    this.setProperty(r, "Заголовок", i);
    let s = this.joinTokens(t.InputValue);
    s && (r.value = s);
    let o = t.inputFieldMultiline?.length ?? 0;
    o > 0 && (this.setProperty(r, "МногострочныйРежим", !0), this.setProperty(r, "Высота", o + 1)), r.typeDescription = this.getTypeByContent(s);
    let a = this.joinTokens(t.InputModifiers);
    this.addInputModifiers(a, r), this.visit(t.properties, { element: r }), this.semanticTokensManager.add(K.InputHeader, t.InputHeader, r);
    let u = [...t.InputValue ?? [], ...t.InputModifiers ?? []];
    return this.semanticTokensManager.add(K.InputValue, u, r), this.semanticTokensManager.add(K.InputMultiline, t.inputFieldMultiline, r), this.semanticTokensManager.add(K.Properties, t.properties, r), r;
  }
  addInputModifiers(t, r) {
    if (t === void 0)
      return;
    const i = {
      с: "КнопкаВыпадающегоСписка",
      в: "КнопкаВыбора",
      х: "КнопкаОчистки",
      x: "КнопкаОчистки",
      д: "КнопкаРегулирования",
      о: "КнопкаОткрытия",
      o: "КнопкаОткрытия"
    };
    for (const s of t) {
      const o = s.toLowerCase();
      i[o] && this.setProperty(r, i[o], !0);
    }
  }
  // #endregion
  // #region checkboxLeftField
  checkboxLeftField(t) {
    return this.checkboxCommonField(t, !0);
  }
  checkboxRightField(t) {
    return this.checkboxCommonField(t, !1);
  }
  checkboxCommonField(t, r) {
    const i = new Zn();
    r && this.setProperty(i, "ПоложениеЗаголовка", "Право"), (t.CheckboxChecked || t.SwitchChecked) && (i.value = !0), (t.SwitchChecked || t.SwitchUnchecked) && this.setProperty(i, "ВидФлажка", "Выключатель"), this.setAligment(t, i);
    let s = kn.joinTokens(t.CheckboxHeader);
    this.setProperty(i, "Заголовок", s), this.visit(t.properties, { element: i });
    let o = [
      ...t.CheckboxChecked ?? [],
      ...t.CheckboxUnchecked ?? [],
      ...t.SwitchChecked ?? [],
      ...t.SwitchUnchecked ?? [],
      ...t.CheckboxHeader ?? []
    ];
    return this.semanticTokensManager.add(K.Checkbox, o, i), this.semanticTokensManager.add(K.Properties, t.properties, i), i;
  }
  // #endregion
  // #region radioButtonField
  radioButtonField(t) {
    const r = new Jn();
    r.value = 0, this.setAligment(t, r);
    let i = kn.joinTokens(t.RadioButtonHeader);
    i && this.setProperty(r, "Заголовок", i);
    let s = this.visitAll(t.radioButtonItem), o = [];
    for (let u = 0; u < s.length; u++) {
      const l = s[u];
      l.checked && (r.value = u), o.push(l.description);
    }
    this.setProperty(r, "СписокВыбора", o), this.visit(t.properties, { element: r });
    let a = [
      ...t.RadioButtonChecked ?? [],
      ...t.RadioButtonUnchecked ?? [],
      ...t.RadioButtonHeader ?? []
    ];
    return this.semanticTokensManager.add(K.RadioButton, a, r), this.semanticTokensManager.add(K.Properties, t.properties, r), r;
  }
  radioButtonItem(t) {
    const r = !!t.RadioButtonChecked, i = this.joinTokens(t.RadioButtonValueDescription) ?? "";
    return { checked: r, description: i };
  }
  // #endregion
  // #region commandBar
  commandBar(t) {
    const r = new er();
    this.setAligment(t, r), this.visit(t.properties, { element: r });
    let i = this.visitAll(t.buttonGroup);
    const s = new dA(r);
    return s.addButtonGroups(i), this.visitAll(t.commandBarLine, { manager: s }), this.semanticTokensManager.add(K.CommandBarSeparator, t.LAngle, r), this.semanticTokensManager.add(K.CommandBarSeparator, t.RAngle, r), this.semanticTokensManager.add(K.CommandBarSeparator, t.ButtonGroup, r), this.semanticTokensManager.add(K.Properties, t.properties, r), r;
  }
  buttonGroup(t) {
    const r = new yn();
    return r.add(q.Items, this.visitAll(t.button, { line: !1 })), this.semanticTokensManager.add(K.CommandBarSeparator, t.VBar, r), r;
  }
  commandBarLine(t, r) {
    const i = this.joinTokens(t.Dots), s = i ? i.length : 0;
    if (!t.button) {
      const a = new yn();
      r.manager.addButton(a, s);
      return;
    }
    const o = this.visit(t.button, { line: !0 });
    r.manager.addButton(o, s);
  }
  button(t, r) {
    const i = new wn();
    let s = this.joinTokens(t.Button);
    if (s && this.setProperty(i, "Заголовок", s), t.leftPicture) {
      let u = this.joinTokens(t.leftPicture);
      u && (u = u.substring(1), this.setProperty(i, "Картинка", u));
    } else if (t.rightPicture) {
      let u = this.joinTokens(t.rightPicture);
      u && (u = u.substring(1), this.setProperty(i, "Картинка", u), this.setProperty(i, "ПоложениеКартинки", "Право"));
    }
    this.visit(t.properties, { element: i }), this.semanticTokensManager.add(K.Properties, t.properties, i);
    let o = [...t.Button ?? [], ...t.leftPicture ?? [], ...t.rightPicture ?? []];
    const a = r.line ? K.LineButton : K.Button;
    return this.semanticTokensManager.add(a, o, i), i;
  }
  // #endregion
  // #region table
  table(t) {
    const r = new Ue(), i = new mA(r);
    this.visit(t.properties, { element: r });
    for (const s of t.tableLine)
      this.visit(s, { manager: i });
    return i.defineColumnsTypeDescription(), this.semanticTokensManager.add(K.Properties, t.properties, r), r;
  }
  tableLine(t, r) {
    r.manager.defineRowType(t.tableCell), this.visitAll(t.tableCell, { manager: r.manager }), this.semanticTokensManager.add(K.TableSeparator, t.VBar, r.manager.getTableElement()), r.manager.nextRow();
  }
  tableCell(t, r) {
    const i = r.manager.getRowType();
    if (i == Ds.Header) {
      this.tableHeaderNode(t, { manager: r.manager });
      return;
    }
    if (i == Ds.Separator) {
      this.tableSeparatorNode(t, { manager: r.manager });
      return;
    }
    this.tableCellNode(t, { manager: r.manager });
  }
  tableHeaderNode(t, r) {
    if (r.manager.isEmptyNode(t)) {
      this.tableEmptyColumnNode(t, { manager: r.manager });
      return;
    }
    this.tableColumnNode(t, { manager: r.manager });
  }
  tableEmptyColumnNode(t, r) {
    r.manager.addHeaderElement(new Fn());
  }
  tableColumnNode(t, r) {
    const i = t.tableDataCell[0].children;
    let s = new kt();
    s.table = r.manager.getTableElement();
    let o = this.joinTokens(i.TableCell);
    /^-+[^-]*-+$/.test(o ?? "") && (s = new Ft(), o = o?.slice(1, -1).trim()), this.setProperty(s, "Заголовок", o?.trim()), this.visit(i.properties, { element: s }), r.manager.addHeaderElement(s), this.semanticTokensManager.add(K.Properties, i.properties, s), this.semanticTokensManager.add(K.TableColumn, i.TableCell, s);
  }
  tableSeparatorNode(t, r) {
    const i = r.manager.addSeparator(t);
    if (!i || !t.tableSeparatorCell || t.tableSeparatorCell.length == 0) return;
    const s = t.tableSeparatorCell[0].children, o = !!s.leftColon, a = !!s.rightColon;
    if (o && !a) {
      i.alignment = lt.Left;
      return;
    }
    if (o && a) {
      i.alignment = lt.Center;
      return;
    }
    !o && a && (i.alignment = lt.Right);
    let u = [...s.leftColon ?? [], ...s.Dashes ?? [], ...s.rightColon ?? []];
    this.semanticTokensManager.add(K.TableSeparator, u, i);
  }
  tableCellNode(t, r) {
    const i = t.tableDataCell[0].children, s = this.joinTokens(i.Dots), o = s ? s.length : 0, a = new Qe(), u = this.joinTokens(i.TableCell);
    a.value = u ?? "", i.CheckboxChecked && (a.hasCheckbox = !0, a.valueCheckbox = !0), i.CheckboxUnchecked && (a.hasCheckbox = !0, a.valueCheckbox = !1), this.visit(i.properties, { element: a });
    let l = [
      ...t.Dots ?? [],
      ...t.CheckboxUnchecked ?? [],
      ...t.CheckboxChecked ?? [],
      ...t.TableCell ?? []
    ];
    this.semanticTokensManager.add(K.Properties, i.properties, a), this.semanticTokensManager.add(K.TableCell, l, a), r.manager.addRowElement(a, o);
  }
  // #region properties
  propertyLine(t) {
    this.visit(t.properties);
  }
  properties(t, r) {
    const i = this.visitAll(t.property);
    for (const s of i) {
      if (r.element instanceof gn && s.key.toLowerCase() == "тип") {
        r.element.typeDescription = this.getTypeDescription(s.value);
        continue;
      }
      if (r.element instanceof kt && s.key.toLowerCase() == "тип") {
        r.element.typeDescription = this.getTypeDescription(
          s.value
        );
        continue;
      }
      let o = s.value.map((a) => a.value);
      Array.isArray(o) && o.length == 1 && (o = o[0]), this.setProperty(r.element, s.key, o);
    }
  }
  property(t) {
    return {
      key: this.joinTokens(t.PropertiesNameText) ?? "",
      value: this.visit(t.propertyValues) ?? ""
    };
  }
  propertyValues(t) {
    return this.visitAll(t.propertyValue);
  }
  propertyValue(t) {
    const r = this.joinTokens(t.PropertiesValueText), i = this.visitAll(t.propertyValueOption);
    return { value: r, options: i };
  }
  propertyValueOption(t) {
    return this.joinTokens(t.PropertiesValueOptionText);
  }
  setProperty(t, r, i) {
    const s = t.properties, o = Hr.clean(r);
    if (!o)
      return;
    const a = o.toLowerCase();
    if (a) {
      for (const u in s)
        u.toLowerCase() === a && s.delete(u);
      if (i === void 0) {
        s.delete(r);
        return;
      }
      s.set(o, i);
    }
  }
  getTypeDescription(t) {
    return Vc.visit(t);
  }
  // #endregion
  // #region utils
  setAligment(t, r) {
    if (t.leftArrowRight) {
      if (t.rightArrowLeft) {
        r.alignment = lt.Center;
        return;
      }
      r.alignment = lt.Right;
      return;
    }
    t.rightArrowRight && (this.setProperty(r, "РастягиватьПоГоризонтали", !0), this.setProperty(r, "АвтоМаксимальнаяШирина", !1));
  }
  getTypeByContent(t) {
    return Kc.getTypeByContent(t);
  }
  visitAll(t, r) {
    return kn.visitAll(this, t, r);
  }
  joinTokens(t) {
    return kn.joinTokens(t);
  }
  // #endregion
}
class CA {
  constructor() {
    c(this, "checkboxTokens", [Un, Bn, Dr, Ur]);
    c(this, "radioButtonTokens", [To, Eo]);
  }
  getTypeToken(e) {
    const t = this.detect(e);
    return Qi(t, t.name, -1, -1, -1, -1, -1, -1);
  }
  detect(e) {
    if (e.length === 0)
      return Gn;
    const { firstToken: t, hasLeftArrow: r } = this.processFirstToken(e);
    if (this.isPropertyLine(t))
      return _o;
    if (this.isCommandBar(t))
      return Lo;
    const { hasVBar: i, hasColon: s, hasRightCheckbox: o, hasRadioButton: a } = this.analyzeTokens(e);
    return this.determineFieldType(i, s, o, a, r, t);
  }
  processFirstToken(e) {
    let t = e[0], r = !1;
    return (t.tokenType === Kn || t.tokenType === Vn) && (r = !0, t = e[1]), { firstToken: t, hasLeftArrow: r };
  }
  isPropertyLine(e) {
    return e.tokenType === $r;
  }
  isCommandBar(e) {
    return e.tokenType === zn;
  }
  analyzeTokens(e) {
    let t = !1, r = !1, i = !1, s = !1, o = !1, a;
    for (const u of e) {
      const l = u;
      if (l.tokenType === $r) {
        o = !0;
        continue;
      }
      if (l.tokenType === ns) {
        o = !1;
        continue;
      }
      if (!o) {
        if (a = l, l.tokenType === en) {
          t = !0;
          continue;
        }
        if (l.tokenType === qt) {
          r = !0;
          continue;
        }
        this.radioButtonTokens.includes(l.tokenType) && (s = !0);
      }
    }
    return a && this.checkboxTokens.includes(a.tokenType) && (i = !0), { hasVBar: t, hasColon: r, hasRightCheckbox: i, hasRadioButton: s };
  }
  determineFieldType(e, t, r, i, s, o) {
    return e && !s ? Po : i ? So : t ? No : r ? xo : this.checkboxTokens.includes(o.tokenType) ? Ro : Gn;
  }
}
class cn {
  constructor(e = 0, t = void 0) {
    c(this, "item", {
      name: "",
      children: { Items: [], Properties: [] }
    });
    c(this, "parent");
    c(this, "indent");
    c(this, "children", []);
    this.indent = e, this.parent = t ?? this, t?.children.push(this);
  }
}
class Us extends cn {
  constructor(t) {
    super();
    c(this, "item", {
      name: "form",
      children: { formHeader: [], Items: [], Properties: [] }
    });
    t && (this.item.children.formHeader = t);
  }
}
class zc extends cn {
  constructor() {
    super(...arguments);
    c(this, "item", {
      name: "editorContainer",
      children: { Items: [], Properties: [] }
    });
  }
}
class AA extends cn {
  constructor(t) {
    super(-1, t);
    c(this, "item", {
      name: "horizontalGroup",
      children: { Items: [], Properties: [] }
    });
    c(this, "children", []);
  }
}
class cu extends cn {
  constructor(t, r, i) {
    super(r, i);
    c(this, "item", {
      name: "verticalGroup",
      children: { GroupHeader: [], Items: [], Properties: [] }
    });
    c(this, "children", []);
    t && this.item.children.GroupHeader.push(t);
  }
}
class bA extends cn {
  constructor() {
    super(...arguments);
    c(this, "item", {
      name: "oneLineGroup",
      children: { Items: [], Properties: [] }
    });
  }
}
class wA extends cn {
  constructor(t) {
    super(-1, t);
    c(this, "item", {
      name: "pages",
      children: { Items: [], Properties: [] }
    });
    c(this, "children", []);
  }
}
class lu extends cn {
  constructor(t, r, i) {
    super(r, i);
    c(this, "item", {
      name: "page",
      children: { PageHeader: [], Items: [], Properties: [] }
    });
    c(this, "children", []);
    t && this.item.children.PageHeader.push(t);
  }
}
class hu extends cn {
  constructor(t) {
    super(-1, t);
    c(this, "item", {
      name: "inline",
      children: { Items: [], Properties: [] }
    });
  }
}
class IA {
  constructor(e) {
    c(this, "exact", !0);
    c(this, "node");
    this.node = e;
  }
}
class Cs {
  constructor(e, t) {
    c(this, "root");
    c(this, "currentLineContainters", []);
    c(this, "nextLineContentainers", []);
    c(this, "parser");
    c(this, "currentGroupIndex", 0);
    c(this, "detector", new CA());
    c(this, "isGroupLine", !1);
    this.root = t, this.parser = e, this.currentLineContainters = [this.root];
  }
  // #region public
  startLine(e) {
    this.isGroupLine = e;
  }
  addPage(e, t) {
    let r = this.getContainerAtIndent(t + 1), i = this.getCreatePagesNode(r);
    const s = this.createPageNode(i, t + 1, e);
    this.addToNextLine(s);
  }
  addHorizontalGroup(e, t) {
    let r = this.getContainerAtIndent(t + 1), i = this.getCreateHorizontalGroupNode(r), s = t + 1;
    for (let o of e) {
      const a = this.createVerticalGroupNode(i, s, o);
      this.addToNextLine(a), s = 0;
    }
  }
  addTokens(e, t, r) {
    const i = this.getContainerAtIndent(t);
    if (e.length > 1) {
      this.addOneLineGroup(i, e, t), this.addToNextLine(i.node);
      return;
    }
    const s = this.getCreateContentNode(i.node), o = e[0];
    o.length > 0 && this.addContent(s, o), (r || o.length === 0) && this.createContentNode(i.node), this.addToNextLine(i.node);
  }
  addContent(e, t) {
    if (!t.length) return;
    const r = this.detector.getTypeToken(t);
    this.addTokenToContentNode(e, r), t.forEach((i) => this.addTokenToContentNode(e, i));
  }
  addOneLineGroup(e, t, r) {
    const i = new bA(r, e.node);
    for (const s of t) {
      const o = this.createContentNode(i);
      this.addContent(o, s);
    }
  }
  next() {
    this.currentGroupIndex++;
  }
  endLine() {
    this.currentLineContainters.splice(0), this.currentLineContainters.push(...this.nextLineContentainers), this.nextLineContentainers.splice(0), this.currentGroupIndex = 0;
  }
  build() {
    return this.buildItem(this.root);
  }
  // #endregion
  // #region content
  createContentNode(e) {
    return new hu(e);
  }
  getCreateContentNode(e) {
    let t = e.children[e.children.length - 1];
    return t && this.isContentNode(t) ? t : this.createContentNode(e);
  }
  addTokenToContentNode(e, t) {
    e.item.children.Items.push(t);
  }
  // #endregion
  // #region page
  getCreatePagesNode(e) {
    return e.exact && this.isPageNode(e.node) ? e.node.parent : new wA(e.node);
  }
  createPageNode(e, t, r) {
    return new lu(r, t, e);
  }
  // #endregion
  // #region group
  getCreateHorizontalGroupNode(e) {
    return e.exact && this.isPageNode(e.node) ? e.node.parent : new AA(e.node);
  }
  createVerticalGroupNode(e, t, r) {
    return new cu(r, t, e);
  }
  // #endregion
  isContainerNode(e) {
    return this.isRootNode(e) || this.isPageNode(e) || this.isVerticalGroupNode(e);
  }
  isRootNode(e) {
    return e instanceof Us || e instanceof zc;
  }
  isPageNode(e) {
    return e instanceof lu;
  }
  isVerticalGroupNode(e) {
    return e instanceof cu;
  }
  isContentNode(e) {
    return e instanceof hu;
  }
  getCurrentContainer() {
    return this.currentGroupIndex < this.currentLineContainters.length ? this.currentLineContainters[this.currentGroupIndex] : this.root;
  }
  getBaseContainer(e) {
    return this.currentGroupIndex == 0 && this.isGroupLine ? this.getBaseFirstColumnContainer(e) : this.root;
  }
  getBaseFirstColumnContainer(e) {
    let t = e;
    for (; !this.isRootNode(t) && !this.isVerticalGroupNode(t); )
      t = t.parent;
    return t;
  }
  getContainerAtIndent(e) {
    const t = this.getCurrentContainer(), r = this.getBaseContainer(t);
    let i = new IA(r);
    i.node = t;
    let s = i.node.indent;
    if (e > s)
      return i.exact = !1, i;
    if (t == r)
      return i;
    for (; s > e; ) {
      let o = i.node.parent;
      if (this.isRootNode(o) || o == r)
        break;
      this.isContainerNode(o) || (o = o.parent), s = o.indent, i.node = o;
    }
    return i;
  }
  // private getLastContainerAtIndent(indent: number): ContainerNode {
  // }
  addToNextLine(e) {
    this.nextLineContentainers.push(e);
  }
  // #region build
  buildItem(e) {
    const t = [], r = e.item;
    for (const i of e.children) {
      if (this.isContentNode(i)) {
        let o = this.parseFields(i);
        this.processProperties(o, t), r.children.Items.push(...o);
        continue;
      }
      this.addProperties(i.item, t);
      let s = this.buildItem(i);
      r.children.Items.push(s);
    }
    return r;
  }
  processProperties(e, t) {
    const r = [];
    for (const i of e) {
      if (i.children.propertyLine) {
        t.push(i);
        continue;
      }
      this.addProperties(i, t), r.push(i), t.length = 0;
    }
    e.length = 0, e.push(...r);
  }
  addProperties(e, t) {
    const r = [];
    for (const i of t) {
      const s = i.children.propertyLine[0];
      r.push(...s.children.properties);
    }
    if (e.name == "field") {
      const i = e, s = this.getFirstChild(i);
      s.children.properties || (s.children.properties = []), s.children.properties.push(...r);
      return;
    }
    e.children.properties = r;
  }
  getFirstChild(e) {
    const t = Object.keys(e.children)[0];
    return e.children[t][0];
  }
  parseFields(e) {
    return this.parser.parseFields(e.item.children.Items);
  }
  // #endregion
}
const vA = new os().getBaseCstVisitorConstructor();
class OA extends vA {
  constructor(t) {
    super();
    c(this, "groupMap");
    this.parser = t, this.groupMap = new Cs(t, new Us(void 0));
  }
  form(t) {
    const r = new Us(t.formHeader);
    if (this.groupMap = new Cs(this.parser, r), t.row)
      for (const i of t.row)
        this.visit(i);
    return this.groupMap.build();
  }
  editorContainer(t) {
    const r = new zc();
    if (this.groupMap = new Cs(this.parser, r), t.row)
      for (const i of t.row)
        this.visit(i);
    return this.groupMap.build();
  }
  row(t) {
    const r = t.column, i = this.visit(t.EOL) > 1;
    this.groupMap.startLine(r.length > 1);
    for (const s of r)
      this.visit(s, { hasSeparator: i }), this.groupMap.next();
    this.groupMap.endLine();
  }
  EOL(t) {
    return t.NewLine ? t.NewLine.length : 0;
  }
  column(t, r) {
    const i = this.visit(t.indents);
    this.visit(t.inline, { indent: i, hasSeparator: r.hasSeparator }), this.visit(t.horizontalGroup, { indent: i }), t.pageHeader && this.groupMap.addPage(t.pageHeader[0], i);
  }
  inline(t, r) {
    let i = [];
    for (const s of t.inlineItem)
      i.push(this.visit(s) ?? []);
    this.groupMap.addTokens(i, r.indent, r.hasSeparator);
  }
  inlineItem(t) {
    return t.InlineText;
  }
  horizontalGroup(t, r) {
    this.groupMap.addHorizontalGroup(t.verticalGroupHeader, r.indent);
  }
  indents(t) {
    if (!t)
      return 0;
    let r = 0;
    for (const i in t)
      t[i].forEach((o) => {
        r += o.image.length;
      });
    return r;
  }
}
const _A = new os().getBaseCstVisitorConstructor();
class xA extends _A {
  propertyValues(e) {
    const t = this.visitAll(e.propertyValue);
    return Vc.visit(t);
  }
  propertyValue(e) {
    const t = this.joinTokens(e.PropertiesValueText), r = this.visitAll(e.propertyValueOption);
    return { value: t, options: r };
  }
  propertyValueOption(e) {
    return this.joinTokens(e.PropertiesValueOptionText);
  }
  visitAll(e, t) {
    return kn.visitAll(this, e, t);
  }
  joinTokens(e) {
    return kn.joinTokens(e);
  }
}
const et = class et {
  static buildTypeDescription(e) {
    const t = et.lexer.tokenize(e);
    et.parser.input = t.tokens;
    const r = et.parser.parseTypeDescription();
    return new xA().visit(r);
  }
  static build(e, t) {
    const r = new Uo(), i = et.lexer.tokenize(e);
    if (et.parser.input = i.tokens, typeof et.parser[t] != "function")
      throw new Error(`Parse method '${String(t)}' is not a function`);
    const o = et.parser[t](), u = new OA(et.parser).visit(o);
    return { element: new EA(r).visit(u), semanticTokensManager: r };
  }
};
c(et, "lexer", new $(jT)), c(et, "parser", new os());
let Bs = et;
class RA {
  format(e) {
    return ce.getFormatter(e).format(e).join(`
`);
  }
}
class NA {
  build(e, t) {
    const r = Bs.build(e, "parseForm");
    t.setSemanticTokensManager(r.semanticTokensManager), t.model.cst = r.element;
  }
}
var PA = Object.defineProperty, Bo = (n, e, t, r) => {
  for (var i = void 0, s = n.length - 1, o; s >= 0; s--)
    (o = n[s]) && (i = o(e, t, i) || i);
  return i && PA(e, t, i), i;
};
class ri {
  constructor(e, t, r) {
    c(this, "item");
    c(this, "path");
    c(this, "isNew");
    this.item = e, this.path = t, this.isNew = r;
  }
}
Bo([
  O({ name: "Элемент" }),
  ie(() => Q, H.discriminatorOptions),
  mt(Qt.transform, { toClassOnly: !0 })
], ri.prototype, "item");
Bo([
  O({ name: "Путь" }),
  ie(() => bn)
], ri.prototype, "path");
Bo([
  O({ name: "ЭтоНовый" })
], ri.prototype, "isNew");
class LA {
  constructor(e, t, r) {
    c(this, "_model");
    c(this, "_path", []);
    c(this, "_text", "");
    c(this, "_semanticTokensManager", new Uo());
    c(this, "builder");
    c(this, "formatter");
    c(this, "_position", { line: 0, column: 0 });
    // region events
    c(this, "onRegisterCursor");
    c(this, "onUnregisterCursor");
    c(this, "onChangeText");
    c(this, "onSelectElement");
    this._model = e, this.builder = t, this.formatter = r;
  }
  // endregion events
  setSemanticTokensManager(e) {
    this._semanticTokensManager = e;
  }
  getCst() {
    return this._model.getElement(this.path);
  }
  setCst(e) {
    this._model.createOrUpdateElement({
      path: this.path,
      item: e,
      isNew: !1
    });
  }
  isConnected() {
    return this.getCst() !== void 0;
  }
  setPosition(e) {
    this._position = e, this.onSelectElement?.(this.getCurrentElementData());
  }
  getPosition() {
    return this._position;
  }
  get model() {
    return this._model;
  }
  get path() {
    return this._path;
  }
  set path(e) {
    this._path = e, this.format(!1);
  }
  get text() {
    return this._text;
  }
  set text(e) {
    this.setText(e, !1, !1);
  }
  getCurrentElement() {
    return this.getElementAtPosition(this._position);
  }
  getElementDataAtPosition(e) {
    const t = this.getElementAtPosition(e), r = t.getCstPath();
    return new ri(t, r, !1);
  }
  getCurrentElementData() {
    return this.getElementDataAtPosition(this._position);
  }
  getCurrentTableElement() {
    let e = this.getCurrentElement();
    for (; e; ) {
      if (e instanceof Ue) return e;
      e = e.parent;
    }
  }
  format(e) {
    const t = this.getCst();
    if (!t) throw new Error("CST not found");
    const r = this.formatter.format(t);
    this.setText(r, e, !0);
  }
  get decorations() {
    return this._semanticTokensManager.getDecorations();
  }
  get links() {
    return this._semanticTokensManager.getLinks();
  }
  getTableElement(e) {
    let t = e;
    for (; t; ) {
      if (t instanceof Ue) return t;
      t = t.parent;
    }
  }
  // region private methods
  setText(e, t, r = !1) {
    this._text !== e && (this._text = e, this.build(e), this.model.afterUpdate({ excludeCursor: this, stopPropagation: r }), this.onChangeText?.(e, t));
  }
  build(e) {
    this.builder.build(e, this);
  }
  getElementAtPosition(e) {
    const t = this._semanticTokensManager.getAtPosition(e.line, e.column);
    if (!t) {
      const r = this.getCst();
      if (!r) throw new Error("CST not found");
      return r;
    }
    return t.element;
  }
  // endregion private methods
}
class $s {
}
c($s, "export", (e) => {
  if (e === void 0) return;
  const t = Xo(e, {
    strategy: "excludeAll",
    groups: ["production"]
  });
  return JSON.stringify(t);
}), c($s, "exportTableData", (e) => {
  const t = Xo(e, {
    strategy: "excludeAll",
    groups: ["production"]
  });
  return JSON.stringify(t);
});
function DA(n, e = !0) {
  try {
    const t = new Zl(), r = new LA(t, new NA(), new RA());
    t.registerCursor(r), r.text = n, e && r.format(!1);
    const i = $s.export(new ri(t.cst, [], !1)) ?? "{}";
    return { text: e ? r.text : n, model: JSON.parse(i), json: i };
  } catch (t) {
    return { text: n, model: null, json: "", error: String(t?.message || t) };
  }
}
const UA = "0.16.5";
export {
  UA as NAKIDKA_VERSION,
  DA as parseForm
};
