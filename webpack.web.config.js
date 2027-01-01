// The web viewer: dist/web/, the page the plugin's web server gives out. It runs in an ordinary browser, so React is
// part of it.
import path from "node:path";
import { fileURLToPath } from "node:url";
import HtmlWebpackPlugin from "html-webpack-plugin";
import MiniCssExtractPlugin from "mini-css-extract-plugin";

const root = path.dirname(fileURLToPath(import.meta.url));

export default {
  mode: "production",
  target: "web",
  entry: "./src/web/main.tsx",
  devtool: false,
  output: {
    path: path.join(root, "dist", "web"),
    publicPath: "/static/",
    filename: "app.js",
    chunkFilename: "[name].js",
    assetModuleFilename: "[name][ext]",
    clean: true,
  },
  resolve: { extensions: [".tsx", ".ts", ".js"] },
  module: {
    rules: [
      { test: /\.tsx?$/, exclude: /node_modules/, loader: "ts-loader", options: { transpileOnly: true } },
      { test: /\.(png|woff2|txt)$/, type: "asset/resource" },
      { test: /\.s?css$/, use: [MiniCssExtractPlugin.loader, "css-loader"] },
      { test: /\.scss$/, loader: "sass-loader" },
      { test: /avif_dec\.js$/, loader: path.join(root, "src", "web", "no-local-path.cjs") },
    ],
  },
  plugins: [new HtmlWebpackPlugin({ template: "./src/web/index.html" }), new MiniCssExtractPlugin({ filename: "app.css" })],
  performance: { hints: false },
};
