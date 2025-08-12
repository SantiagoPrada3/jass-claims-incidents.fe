const PROXY_CONFIG = [
  {
    context: [
      "/api/v1"
    ],
    target: "http://localhost:8084",
    secure: false,
    changeOrigin: true,
    pathRewrite: {
      "^/api/v1": "/api/v1"
    }
  }
];

module.exports = PROXY_CONFIG;