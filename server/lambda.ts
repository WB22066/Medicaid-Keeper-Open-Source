// AWS Lambda handler for serverless deployment
import serverlessExpress from '@vendia/serverless-express';
import express from 'express';
import cors from 'cors';
import { cleanupServerlessConnections } from './serverless';
import { registerRoutes } from './routes';

let cachedServer: any;

async function createServer() {
  if (cachedServer) {
    return cachedServer;
  }

  const app = express();
  
  // Enable CORS for serverless
  app.use(cors({
    origin: process.env.ALLOWED_ORIGINS?.split(',') || '*',
    credentials: true,
  }));

  // Parse JSON bodies
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Health check endpoint
  app.get('/health', (req, res) => {
    res.json({ 
      status: 'healthy', 
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV,
      serverless: true
    });
  });

  // Register all routes
  await registerRoutes(app);

  cachedServer = serverlessExpress({ app });
  return cachedServer;
}

export const handler = async (event: any, context: any) => {
  // Prevent Lambda from timing out
  context.callbackWaitsForEmptyEventLoop = false;
  
  try {
    const server = await createServer();
    const response = await server(event, context);
    
    // Cleanup connections on cold start end
    if (process.env.NODE_ENV === 'production') {
      setTimeout(() => {
        cleanupServerlessConnections();
      }, 100);
    }
    
    return response;
  } catch (error) {
    console.error('Lambda handler error:', error);
    return {
      statusCode: 500,
      body: JSON.stringify({ 
        message: 'Internal server error',
        error: process.env.NODE_ENV === 'development' ? (error as Error).message : undefined
      }),
    };
  }
};