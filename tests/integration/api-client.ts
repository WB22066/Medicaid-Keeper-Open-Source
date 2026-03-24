import { logger } from './test-logger';
import FormData from 'form-data';
import http from 'http';

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:5000';

interface RequestOptions {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  path: string;
  body?: any;
  cookie?: string;
  headers?: Record<string, string>;
  formData?: FormData;
}

interface ApiResponse<T = any> {
  status: number;
  data: T;
  headers: Headers;
  duration: number;
  cookie?: string;
}

export class ApiClient {
  private cookie: string = '';
  private role: string = '';
  private userId: string = '';

  setSession(cookie: string, role: string, userId: string) {
    this.cookie = cookie;
    this.role = role;
    this.userId = userId;
  }

  getSession() {
    return { cookie: this.cookie, role: this.role, userId: this.userId };
  }

  clearSession() {
    this.cookie = '';
    this.role = '';
    this.userId = '';
  }

  async request<T = any>(options: RequestOptions): Promise<ApiResponse<T>> {
    const start = Date.now();
    const url = `${BASE_URL}${options.path}`;
    
    const headers: Record<string, string> = {
      ...options.headers,
    };

    if (options.cookie) {
      headers['Cookie'] = options.cookie;
    } else if (this.cookie) {
      headers['Cookie'] = this.cookie;
    }

    if (options.body && !options.formData) {
      headers['Content-Type'] = 'application/json';
    }

    logger.request(options.method, options.path, options.body);

    try {
      const fetchOptions: RequestInit = {
        method: options.method,
        headers,
        credentials: 'include',
      };

      if (options.formData) {
        fetchOptions.body = options.formData;
      } else if (options.body) {
        fetchOptions.body = JSON.stringify(options.body);
      }

      const response = await fetch(url, fetchOptions);
      const duration = Date.now() - start;

      let data: any;
      const contentType = response.headers.get('content-type');
      if (contentType?.includes('application/json')) {
        data = await response.json();
      } else {
        data = await response.text();
      }

      const setCookie = response.headers.get('set-cookie');
      
      logger.response(response.status, data, duration);

      return {
        status: response.status,
        data,
        headers: response.headers,
        duration,
        cookie: setCookie || undefined,
      };
    } catch (error: any) {
      const duration = Date.now() - start;
      logger.error(`Request failed: ${error.message}`);
      return {
        status: 0,
        data: { error: error.message },
        headers: new Headers(),
        duration,
      };
    }
  }

  async get<T = any>(path: string, options?: Partial<RequestOptions>): Promise<ApiResponse<T>> {
    return this.request<T>({ method: 'GET', path, ...options });
  }

  async post<T = any>(path: string, body?: any, options?: Partial<RequestOptions>): Promise<ApiResponse<T>> {
    return this.request<T>({ method: 'POST', path, body, ...options });
  }

  async patch<T = any>(path: string, body?: any, options?: Partial<RequestOptions>): Promise<ApiResponse<T>> {
    return this.request<T>({ method: 'PATCH', path, body, ...options });
  }

  async put<T = any>(path: string, body?: any, options?: Partial<RequestOptions>): Promise<ApiResponse<T>> {
    return this.request<T>({ method: 'PUT', path, body, ...options });
  }

  async delete<T = any>(path: string, options?: Partial<RequestOptions>): Promise<ApiResponse<T>> {
    return this.request<T>({ method: 'DELETE', path, ...options });
  }

  async postFormData<T = any>(path: string, formData: FormData): Promise<ApiResponse<T>> {
    const start = Date.now();
    const url = `${BASE_URL}${path}`;
    
    const headers: Record<string, string> = {
      ...formData.getHeaders(),
      'Content-Length': String(formData.getLengthSync()),
    };

    if (this.cookie) {
      headers['Cookie'] = this.cookie;
    }

    logger.request('POST', path, '[FormData]');

    return new Promise((resolve) => {
      const urlObj = new URL(url);
      
      const req = http.request({
        hostname: urlObj.hostname,
        port: urlObj.port || 80,
        path: urlObj.pathname + urlObj.search,
        method: 'POST',
        headers,
        timeout: 30000,
      }, (res: any) => {
        let body = '';
        res.on('data', (chunk: any) => body += chunk);
        res.on('end', () => {
          const duration = Date.now() - start;
          let data: any;
          try {
            data = JSON.parse(body);
          } catch {
            data = body;
          }
          
          const setCookie = res.headers['set-cookie']?.[0];
          logger.response(res.statusCode, data, duration);
          
          resolve({
            status: res.statusCode,
            data,
            headers: new Headers(res.headers),
            duration,
            cookie: setCookie,
          });
        });
      });
      
      req.on('error', (error: any) => {
        const duration = Date.now() - start;
        logger.error(`FormData request error: ${error.message}`);
        resolve({
          status: 0,
          data: { error: error.message },
          headers: new Headers(),
          duration,
        });
      });
      
      req.on('timeout', () => {
        const duration = Date.now() - start;
        logger.error('FormData request timed out');
        req.destroy();
        resolve({
          status: 0,
          data: { error: 'Request timed out' },
          headers: new Headers(),
          duration,
        });
      });
      
      formData.pipe(req);
    });
  }
}

export const enrolleeClient = new ApiClient();
export const caseManagerClient = new ApiClient();
export const stateAdminClient = new ApiClient();
export const superAdminClient = new ApiClient();
export const unauthenticatedClient = new ApiClient();
