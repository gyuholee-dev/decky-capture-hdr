// Browser mockup of the panel and the viewer (npm run serve). @decky/ui and @decky/api are replaced by the
// stand-ins under preview/mocks. PREVIEW_PORT serves it on another port.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync as read } from "node:fs";
import webpack from "webpack";

import HtmlWebpackPlugin from "html-webpack-plugin";

const root = path.dirname(fileURLToPath(import.meta.url));

const pkg = JSON.parse(read(path.join(root, "package.json"), "utf-8"));
// Values from package.json that the plugin shows on its info page.
const pluginInfo = new webpack.DefinePlugin({
  __PLUGIN_VERSION__: JSON.stringify(pkg.version),
  __PLUGIN_AUTHOR__: JSON.stringify(pkg.author),
  __PLUGIN_LICENSE__: JSON.stringify(pkg.license),
  __REPO_URL__: JSON.stringify(pkg.repository.url.replace(/^git\+/, "").replace(/\.git$/, "")),
});

export default {
  mode: "development",
  target: "web",
  entry: "./preview/main.tsx",
  devtool: "eval-source-map",
  output: { path: path.join(root, "release", "preview"), clean: true },
  resolve: {
    extensions: [".tsx", ".ts", ".js"],
    alias: {
      "@decky/ui": path.join(root, "preview", "mocks", "decky-ui.tsx"),
      "@decky/api": path.join(root, "preview", "mocks", "decky-api.ts"),
    },
  },
  module: {
    rules: [
      { test: /\.tsx?$/, exclude: /node_modules/, loader: "ts-loader", options: { transpileOnly: true } },
      { test: /\.svg$/, type: "asset/source" },
      { test: /\.css$/, use: ["style-loader", "css-loader"] },
      { test: /\.scss$/, use: ["style-loader", "css-loader", "sass-loader"] }, // the web viewer's notice
    ],
  },
  plugins: [new HtmlWebpackPlugin({ template: "./preview/index.html" }), pluginInfo],
  devServer: { port: Number(process.env.PREVIEW_PORT) || 5174, hot: true, open: false },
  performance: { hints: false },
};
