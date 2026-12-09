import { closeExpiredSprints } from './service/sprintAccess';
import app from './app';
import env from './config/env';
import { connectDatabase } from './config/database';
import { createServer } from 'http';
import { configureSockets } from './sockets/socket';

async function startserver(): Promise<void> {
    await connectDatabase();

    const closeSprints = () => void closeExpiredSprints().catch(error => console.error('No se pudieron cerrar los sprints vencidos:', error));
    closeSprints();
    const expiryTimer = setInterval(closeSprints, 30_000);
    expiryTimer.unref();

    const httpServer = createServer(app);
    configureSockets(httpServer);

    httpServer.listen(env.port, () => {
        console.log(`Servidor HTTP y WebSockets escuchando en el puerto ${env.port}`);
        console.log(`Ver estado del servidor: ${env.serverUrl}/api/health`);
    });
} 

startserver();