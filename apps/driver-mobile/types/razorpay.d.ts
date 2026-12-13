declare module 'react-native-razorpay' {
  export interface RazorpayOptions {
    key: string;
    amount: string;
    currency: string;
    order_id: string;
    name: string;
    description: string;
    prefill?: {
      name?: string;
      email?: string;
      contact?: string;
    };
    theme?: { color: string };
  }

  export interface RazorpayPaymentResponse {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  }

  const RazorpayCheckout: {
    open(options: RazorpayOptions): Promise<RazorpayPaymentResponse>;
  };
  export default RazorpayCheckout;
}
