/**
 * Process handlers of the API app, moved unchanged from index.ts into their own
 * module so they can be installed on any process object. index.ts installs them on
 * the real `process`; tests install them on a fake one.
 */
export const installProcessHandlers = (proc: NodeJS.Process = process) => {
  proc.on("uncaughtException", function (exception) {
    if (proc.stderr) {
      proc.stderr.write(exception.message);
    } else {
      console.error(exception);
    }
  });

  proc.on("unhandledRejection", (reason, p) => {
    var message = '"Unhandled Rejection at: Promise '
      .concat(p as any, " reason: ")
      .concat(reason as any);
    if (proc.stderr) {
      proc.stderr.write(message);
    } else {
      console.error(message);
    }
  });
  proc.on("exit", (code) => {
    console.log("Process exited with code: ".concat(code as any));
  });
  proc.on("SIGTERM", (/* signal */) => {
    console.log(
      "Process ".concat(proc.pid as any, " received a SIGTERM signal")
    );
    proc.exit(0);
  });
  proc.on("SIGINT", (/* signal */) => {
    console.log("Process ".concat(proc.pid as any, " has been interrupted"));
    proc.exit(0);
  });
};
