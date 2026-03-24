declare module 'smpp' {
  interface SMPPSession {
    bind_transceiver(options: any, callback: (pdu: any) => void): void;
    submit_sm(options: any, callback: (pdu: any) => void): void;
    deliver_sm_resp(options: any): void;
    on(event: string, callback: (data?: any) => void): void;
    close(): void;
  }

  function connect(options: any): SMPPSession;
  
  const smpp: {
    connect: typeof connect;
  };
  
  export = smpp;
}