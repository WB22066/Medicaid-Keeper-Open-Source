import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const smpp = require('smpp');
import { EventEmitter } from 'events';

export interface SMPPConfig {
  host: string;
  port: number;
  system_id: string;
  password: string;
  system_type?: string;
  interface_version?: number;
  addr_ton?: number;
  addr_npi?: number;
  address_range?: string;
}

export interface SMPPMessage {
  from: string;
  to: string;
  message: string;
  id?: string;
}

export class SMPPClient extends EventEmitter {
  private session: any = null;
  private config: SMPPConfig;
  private isConnected: boolean = false;
  private reconnectAttempts: number = 0;
  private maxReconnectAttempts: number = 5;
  private reconnectDelay: number = 5000;

  constructor(config: SMPPConfig) {
    super();
    this.config = {
      system_type: '',
      interface_version: 0x34,
      addr_ton: 0,
      addr_npi: 0,
      address_range: '',
      ...config
    };
  }

  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      try {

        
        this.session = smpp.connect({
          host: this.config.host,
          port: this.config.port,
          debug: process.env.NODE_ENV === 'development'
        });

        this.session.bind_transceiver({
          system_id: this.config.system_id,
          password: this.config.password,
          system_type: this.config.system_type,
          interface_version: this.config.interface_version,
          addr_ton: this.config.addr_ton,
          addr_npi: this.config.addr_npi,
          address_range: this.config.address_range
        }, (pdu: any) => {
          if (pdu.command_status === 0) {
            console.log('✅ SMPP connection established successfully');
            this.isConnected = true;
            this.reconnectAttempts = 0;
            this.emit('connected');
            resolve();
          } else {
            console.error('❌ SMPP bind failed:', pdu);
            this.emit('error', new Error(`SMPP bind failed with status: ${pdu.command_status}`));
            reject(new Error(`SMPP bind failed with status: ${pdu.command_status}`));
          }
        });

        this.session.on('deliver_sm', (pdu: any) => {
          console.log('📨 Received SMS via SMPP:', pdu);
          
          // Send deliver_sm_resp
          this.session.deliver_sm_resp({
            sequence_number: pdu.sequence_number,
            command_status: 0
          });

          // Parse the incoming message
          const message: SMPPMessage = {
            from: pdu.source_addr,
            to: pdu.destination_addr,
            message: pdu.short_message?.message || pdu.short_message || '',
            id: pdu.sequence_number?.toString()
          };

          this.emit('message', message);
        });

        this.session.on('close', () => {
          console.log('🔌 SMPP connection closed');
          this.isConnected = false;
          this.emit('disconnected');
          this.attemptReconnect();
        });

        this.session.on('error', (error: Error) => {
          console.error('❌ SMPP session error:', error);
          this.emit('error', error);
        });

      } catch (error) {
        console.error('❌ Failed to create SMPP session:', error);
        reject(error);
      }
    });
  }

  async sendSMS(message: SMPPMessage): Promise<string> {
    return new Promise((resolve, reject) => {
      if (!this.isConnected || !this.session) {
        reject(new Error('SMPP client not connected'));
        return;
      }

      try {
        console.log('📤 Sending SMS via SMPP:', { from: message.from, to: message.to, text: message.message.substring(0, 50) + '...' });

        this.session.submit_sm({
          source_addr_ton: 1,
          source_addr_npi: 1,
          source_addr: message.from,
          dest_addr_ton: 1,
          dest_addr_npi: 1,
          destination_addr: message.to,
          esm_class: 0,
          protocol_id: 0,
          priority_flag: 0,
          schedule_delivery_time: '',
          validity_period: '',
          registered_delivery: 1,
          replace_if_present_flag: 0,
          data_coding: 0,
          sm_default_msg_id: 0,
          short_message: message.message
        }, (pdu: any) => {
          if (pdu.command_status === 0) {
            console.log('✅ SMS sent successfully via SMPP, message ID:', pdu.message_id);
            resolve(pdu.message_id);
          } else {
            console.error('❌ Failed to send SMS via SMPP:', pdu);
            reject(new Error(`Failed to send SMS: ${pdu.command_status}`));
          }
        });
      } catch (error) {
        console.error('❌ Error sending SMS via SMPP:', error);
        reject(error);
      }
    });
  }

  private attemptReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('❌ Max SMPP reconnection attempts reached');
      this.emit('maxReconnectAttemptsReached');
      return;
    }

    this.reconnectAttempts++;
    console.log(`🔄 Attempting SMPP reconnection ${this.reconnectAttempts}/${this.maxReconnectAttempts} in ${this.reconnectDelay}ms`);

    setTimeout(() => {
      this.connect().catch((error) => {
        console.error('❌ SMPP reconnection failed:', error);
        this.attemptReconnect();
      });
    }, this.reconnectDelay);
  }

  disconnect(): void {
    if (this.session) {
      console.log('🔌 Disconnecting SMPP client');
      this.session.close();
      this.session = null;
      this.isConnected = false;
    }
  }

  isConnectedStatus(): boolean {
    return this.isConnected;
  }
}

export default SMPPClient;