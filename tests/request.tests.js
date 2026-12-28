const http = require('http');
const nock = require('nock');
const { expect } = require('chai');
const { request } = require('../src/wrappers');

describe('Request wrapper tests', () => {
  const jwksHost = 'http://my-authz-server';
  const uri = `${jwksHost}/.well-known/jwks.json`;
  const jwksJson = {
    keys: [
      {
        alg: 'RS256',
        kty: 'RSA',
        use: 'sig',
        x5c: [ 'pk1' ],
        kid: 'ABC'
      },
      {
        alg: 'RS256',
        kty: 'RSA',
        use: 'sig',
        x5c: [],
        kid: '123'
      }
    ]
  };

  beforeEach(() => {
    nock.cleanAll();
  });

  it('should make a successful request to specified uri', (done) => {
    nock(jwksHost)
      .get('/.well-known/jwks.json')
      .reply(200, jwksJson);

    request({ uri })
      .then((data) => {
        expect(data).to.deep.equal(jwksJson);
        done();
      })
      .catch(done);
  });

  it('should handle errors', (done) => {
    const errorMsg = 'Server response error!!';
    nock(jwksHost)
      .get('/.well-known/jwks.json')
      .reply(500, function () { this.req.response.statusMessage = errorMsg; });
      
    request({ uri })
      .then(() => done('Should have thrown error'))
      .catch((err) => { 
        expect(err.errorMsg).to.eql(errorMsg); 
        done();
      });
  });

  it('should set a timeout when specified', (done) => {
    const timeout = 999999;

    nock(jwksHost)
      .get('/.well-known/jwks.json')
      .reply(200, function () { 
        const { options } = this.req;
        expect(options.timeout).to.equal(timeout);
        done();
      });
      
    request({ uri, timeout });
  });

  it('should destroy the request when reaches the timeout', (done) => {
    const timeout = 5;
    const latency = timeout + 5;
    const errorCode = 'ECONNRESET';

    nock(jwksHost)
      .get('/.well-known/jwks.json')
      .delay(latency)
      .reply(200, jwksJson);

    request({ uri, timeout })
      .then(() => done('Should have thrown error'))
      .catch((err) => {
        expect(err.code).to.eql(errorCode);
        done();
      });
  });

  describe('when the response is cut off after the headers', () => {
    let server;

    const listen = (handler) => new Promise((resolve) => {
      server = http.createServer(handler).listen(0, '127.0.0.1', () => {
        resolve(`http://127.0.0.1:${server.address().port}`);
      });
    });

    afterEach((done) => {
      server.closeAllConnections();
      server.close(done);
    });

    it('should reject when the connection is closed', async () => {
      const uri = await listen((req, res) => {
        res.write('{"keys":[', () => res.destroy());
      });

      const err = await request({ uri }).then(() => null, (e) => e);
      expect(err.code).to.equal('ECONNRESET');
    });

    it('should reject when the timeout is reached', async () => {
      const uri = await listen((req, res) => {
        res.write('{"keys":[');
      });

      const err = await request({ uri, timeout: 50 }).then(() => null, (e) => e);
      expect(err.code).to.equal('ECONNRESET');
    });
  });

  it('should set modify headers when specified in options', (done) => {
    const headers = { 'test': '123' };

    nock(jwksHost)
      .get('/.well-known/jwks.json')
      .reply(200, function () { 
        const { options } = this.req;
        expect(options.headers.test).to.equal(headers.test);
        done();
      });
      
    request({ uri, headers });
  });

  it('should set an agent when specified', (done) => {
    const agent = { testAgent: true };

    nock(jwksHost)
      .get('/.well-known/jwks.json')
      .reply(200, function () { 
        const { options } = this.req;
        expect(options.agent).to.equal(agent);
        done();
      });
      
    request({ uri, agent });
  });

  describe('when fetcher is specified', () => {
    it('should use the specified fetcher to make the request', (done) => {
      request({ 
        uri,
        fetcher: (url) => new Promise((resolve) => {
          expect(url).to.equal(uri);
          resolve(jwksJson);
        })
      })
        .then((data) => {
          expect(data).to.deep.equal(jwksJson);
          done();
        })
        .catch(done);
    });
  });

  it('should reject with the ArgumentError message for malformed URI', (done) => {
    const badUrl = 'not-a-valid-url';
    request({ uri: badUrl })
      .then(() => done('Should have thrown error'))
      .catch((err) => {
        expect(err.message).to.equal('Invalid JWKS URI: The provided URI is not a valid URL.');
        done();
      });
  });
});
