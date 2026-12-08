import env from "./config/env.js";
import app from "./app.js";
import prisma from "./config/prisma.js";
import logger from "./utils/logger.js";
import { startScheduler, stopScheduler } from "./services/content/scheduler.js";
import { registerNotificationListeners } from "./services/notifications/notification.listeners.js";
import { startNotificationScheduler, stopNotificationScheduler } from "./services/notifications/notification.scheduler.js";
import { initProvider } from "./services/notifications/providers/index.js";

async function start() {
  try {
    await prisma.$queryRaw`SELECT 1`; // $connect() est paresseux avec un driver adapter
    logger.info("Connexion à la base de données réussie");
    const provider = await initProvider(); // Web Push : clés VAPID chargées ou créées avant d'accepter des abonnements
    logger.info(`Notifications : ${provider.name}${provider.enabled ? "" : " (désactivé)"}`);

    const server = app.listen(env.port, () =>
      logger.info(`EVC API démarrée sur http://localhost:${env.port} (${env.nodeEnv})`)
    );

    // Publication programmée des événements et actualités (désactivable : SCHEDULER_ENABLED=false)
    if (process.env.SCHEDULER_ENABLED !== "false") startScheduler();

    // Notifications : abonnement aux événements de domaine (toujours) et envoi des notifications dues (désactivable avec le planificateur)
    registerNotificationListeners();
    if (process.env.SCHEDULER_ENABLED !== "false") startNotificationScheduler();

    const shutdown = (signal) => {
      logger.info(`${signal} reçu, arrêt en cours...`);
      stopScheduler();
      stopNotificationScheduler();
      server.close(async () => {
        await prisma.$disconnect();
        process.exit(0);
      });
    };
    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
  } catch (error) {
    logger.error("Échec du démarrage", error);
    process.exit(1);
  }
}

process.on("unhandledRejection", (reason) => logger.error("unhandledRejection", reason));

start();
