import path from "path";
import fs from "fs/promises";
import { compile, type CompileOptions } from "svelte/compiler";
import { escapeCSS } from "./src/utils.ts";
import { spawn } from "child_process";

const isDev = process.argv.includes("--dev");

const ROOT = process.cwd();
const SRC = path.join(ROOT, "src");
const PUBLIC = path.join(ROOT, "public");
const BUILD = path.join(ROOT, "dist");

type TailwindIO = {
  isReplacing?: boolean;
  path: string;
};

const CONFIG = {
  esbuild: {
    args: isDev
      ? ["--sourcemap=inline"]
      : [
          "--minify",
          "--tree-shaking=true",
          "--drop:console",
          "--drop:debugger",
          "--legal-comments=none",
        ],
    filesToBuild: ["background.ts", "content.ts", "popup.ts"],
  },

  extension: {
    artifactsDir: BUILD,
    filename: "dark-mode.xpi",
  },

  tailwind: {
    args: isDev ? [] : ["-m"],
    in: path.join(SRC, "base.css"),
    out: [
      {
        path: path.join(BUILD, "popup.css"),
      },
      {
        isReplacing: true,
        path: path.join(BUILD, "content.js"),
      },
    ] as TailwindIO[],
  },

  svelte: {
    globalName: "app",
    format: isDev ? "esm" : "iife",
    compileOptions: {
      dev: isDev,
      css: "injected",
    } satisfies CompileOptions,
  },
};

async function compileSvelteFile(path: string) {
  const source = await fs.readFile(path, "utf8");
  const { js, warnings } = compile(source, {
    filename: path,
    generate: "client",
    ...CONFIG.svelte.compileOptions,
  });

  if (warnings.length) {
    for (const warning of warnings) {
      console.warn(warning.code);
      if (warning.filename && warning.position) {
        console.log(
          `${warning.filename}:${warning.position[0]}:${warning.position[1]}`,
        );
      }
      console.warn(warning.stack ?? "");
      console.warn(warning.message);
    }
  }

  return js.code;
}

async function compileSvelteFiles(dir: string) {
  const promises: Promise<void>[] = [];

  async function walk(currentDir: string) {
    const entries = await fs.readdir(currentDir, {
      withFileTypes: true,
    });

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);

      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith(".svelte")) {
        promises.push(
          new Promise(async (res) => {
            const compiledJS = await compileSvelteFile(fullPath);
            await fs.writeFile(dir + fullPath.slice(SRC.length), compiledJS);
            res();
          }),
        );
      }
    }
  }

  await walk(SRC);

  return promises;
}

async function buildScripts() {
  const tmpDir = path.join(ROOT, "tmp");
  await fs.mkdir(tmpDir);
  await Promise.all([
    fs.cp(PUBLIC, BUILD, { recursive: true, force: true }),
    fs.cp(SRC, tmpDir, {
      recursive: true,
      filter: (f) => !f.endsWith(".svelte"),
    }),
    ...(await compileSvelteFiles(tmpDir)),
  ]);

  const css = runCommand(
    "tailwindcss",
    ["-i", CONFIG.tailwind.in, "-o", "-", ...CONFIG.tailwind.args],
    {
      captureOutput: true,
    },
  ).then((result) => {
    if (!result.stdout) {
      throw `TailwindCSS Error: ${result.stderr || "No CSS was generated"}`;
    }

    return result.stdout;
  });

  try {
    await Promise.all(
      CONFIG.esbuild.filesToBuild.map(async (input) => {
        const args = [
          path.join(tmpDir, input),
          "--bundle",
          `--outfile=${path.join(BUILD, input.replace(/\.ts$/, ".js"))}`,
          "--platform=browser",
          "--target=es2020",
          `--format=${CONFIG.svelte.format}`,
          `--global-name=${CONFIG.svelte.globalName}`,
          "--loader:.svelte=js",
          ...CONFIG.esbuild.args,
        ];

        await runCommand("esbuild", args);
        console.log(`✅ Built ${input}`);
      }),
    );
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }

  await buildCss(await css);
}

async function buildCss(css: string) {
  await Promise.all(
    CONFIG.tailwind.out.map(async (file) => {
      if (file.isReplacing) {
        let content = await fs.readFile(file.path, "utf8");
        content = content.replace(
          '/* @import "tailwindcss"; */',
          escapeCSS(css),
        );
        await fs.writeFile(file.path, content);
      } else {
        await fs.writeFile(file.path, css);
      }

      console.log(
        `✅ TailwindCSS compiled to ${path.relative(ROOT, file.path)}`,
      );
    }),
  );
}

async function packageExtension() {
  const files = await fs
    .readdir(BUILD)
    .then((d) => d.filter((f) => f !== CONFIG.extension.filename));

  await runCommand("bsdtar", [
    "-C",
    CONFIG.extension.artifactsDir,
    "--format=zip",
    "--options=compression-level=9",
    "-cf",
    path.join(BUILD, CONFIG.extension.filename),
    ...files,
  ]);
  console.log(`✅ Extension packaged to ${CONFIG.extension.filename}`);
}

export interface RunCommandOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  captureOutput?: boolean;
}

export async function runCommand(
  cmd: string,
  args: string[] = [],
  options: RunCommandOptions = {},
): Promise<{ code: number; stdout?: string; stderr?: string }> {
  return new Promise((resolve, reject) => {
    const { captureOutput, cwd, env } = options;
    const id = `${cmd} ${args.join(" ")}`;

    const child = spawn(cmd, args, {
      cwd,
      env: env ?? process.env,
      stdio: captureOutput
        ? ["inherit", "pipe", "pipe"]
        : ["inherit", "inherit", "inherit"],
    });

    let stdout = "";
    let stderr = "";

    if (captureOutput) {
      child.stdout!.on("data", (chunk) => {
        stdout += chunk.toString();
      });

      child.stderr!.on("data", (chunk) => {
        stderr += chunk.toString();
      });
    }

    child.on("error", (err) => reject(err));

    child.on("close", (code) => {
      if (code === null) {
        return reject(
          new Error(`[${id}] Process terminated without exit code`),
        );
      }
      if (code !== 0) {
        return reject(
          new Error(`[${id}] Process terminated with code ${code}\n${stderr}`),
        );
      }

      resolve({
        code,
        stdout: captureOutput ? stdout : undefined,
        stderr: captureOutput ? stderr : undefined,
      });
    });
  });
}

async function runBuild() {
  const msg = "🎉 Build complete";
  console.time(msg);
  await fs.rm(BUILD, { recursive: true, force: true });
  await fs.mkdir(BUILD, { recursive: true });
  await buildScripts();
  await packageExtension();
  console.timeEnd(msg);
}

runBuild().catch((err) => {
  console.error("💥 Build failed:", err);
  process.exit(1);
});
