import { database, application } from "./api";
const db = database(process.env.DB_FILE || "papertrail.sqlite");
for (const port of [3100, 3101]) {
  application(db, port === 3100).listen(port, "127.0.0.1", () =>
    console.log(
      (port === 3100 ? "Operations" : "Customer") + " http://127.0.0.1:" + port,
    ),
  );
}
