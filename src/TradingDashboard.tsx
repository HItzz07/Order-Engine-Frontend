import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Send, Activity, XCircle, Cpu, ArrowRightLeft, Layers, ChevronDown } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

// --- Utility for clean classes ---
function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}

// --- Types ---
type OrderType = 'market' | 'limit' | 'sniper';

interface OrderFormData {
    tokenIn: string;
    tokenOut: string;
    amountIn: number;
    slippage: number;
    orderType: OrderType;
}

interface OrderResponse {
    orderId: string;
    status: string;
    websocketUrl: string;
}

interface ActiveOrder extends OrderResponse {
    id: string;
    createdAt: number;
    details: OrderFormData;
}

// --- Configuration ---
const API_URL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:3000/api/orders/execute';
const WS_URL = import.meta.env.VITE_WS_URL || 'ws://127.0.0.1:3000';
const MAX_ACTIVE_ORDERS = 20; // UPDATED to 10

// --- Component: Thread Status Bar (Right Side) ---
const OrderThread = ({ order, onRemove }: { order: ActiveOrder; onRemove: (id: string) => void }) => {
    const [latestStatus, setLatestStatus] = useState<string>('CONNECTING');
    const [dexInfo, setDexInfo] = useState<{ name: string | null; price: string } | null>(null);
    const [isConnected, setIsConnected] = useState(false);

    const socketRef = useRef<WebSocket | null>(null);

    // Status helpers
    const isFinished = ['CONFIRMED', 'SUCCESS', 'CLOSED', 'FAILED', 'ERROR'].includes(latestStatus);
    const isSuccess = ['FILLED', 'CONFIRMED', 'SUCCESS'].includes(latestStatus);
    const isError = ['CLOSED', 'FAILED', 'ERROR'].includes(latestStatus);

    useEffect(() => {
        if (!order.websocketUrl) return;

        const ws = new WebSocket(order.websocketUrl);
        socketRef.current = ws;

        ws.onopen = () => {
            setIsConnected(true);
            setLatestStatus('PENDING');
        };

        ws.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);

                // 1. Update Status
                if (data.status) {
                    setLatestStatus(data.status.toUpperCase());
                }

                // 2. Extract DEX/Price info (PERSISTING OLD DATA)
                if (data.dex || data.price) {
                    setDexInfo(prev => ({
                        // Use new dex name if present, otherwise fallback to previous name, otherwise null
                        name: data.dex || prev?.name || null,
                        // Use new price if present, otherwise fallback to previous price
                        price: data.price ? `$${data.price}` : (prev?.price || '---')
                    }));
                }
            } catch (e) {
                setLatestStatus('PROCESSING');
            }
        };

        ws.onerror = () => setLatestStatus('ERROR');
        ws.onclose = () => {
            setIsConnected(false);
            // If we didn't end in a success state, mark as closed
            if (!isSuccess) setLatestStatus('CLOSED');
        };

        return () => {
            if (ws.readyState === 1) ws.close();
        };
    }, [order.websocketUrl]);

    // Determine Status Box Color
    const getStatusColor = (s: string) => {
        if (s === 'FILLED' || s === 'SUCCESS' || s === 'CONFIRMED') return 'text-green-400 border-green-500/50 bg-green-500/10 shadow-[0_0_15px_rgba(74,222,128,0.1)]';
        if (s === 'SUBMITTED') return 'text-emerald-400 border-emerald-500/50 bg-emerald-500/10';
        if (s === 'ERROR' || s === 'FAILED' || s === 'CLOSED') return 'text-red-400 border-red-500/50 bg-red-500/10';
        if (s === 'BUILDING' || s === 'PROCESSING') return 'text-purple-400 border-purple-500/50 bg-purple-500/10';
        return 'text-amber-400 border-amber-500/50 bg-amber-500/10';
    };

    // Helper for Type Badge Colors
    const getTypeBadgeStyle = (type: OrderType) => {
        switch (type) {
            case 'sniper': return 'text-rose-400 bg-rose-500/10 border-rose-500/20';
            case 'limit': return 'text-indigo-400 bg-indigo-500/10 border-indigo-500/20';
            default: return 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20';
        }
    };

    return (
        <motion.div
            layout
            initial={{ opacity: 0, x: -50 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 50, transition: { duration: 0.2 } }}
            className="relative group mb-4"
        >
            {/* The Thread Container */}
            <div className="flex items-center w-full h-20 bg-slate-900/80 border border-slate-700 rounded-lg shadow-lg backdrop-blur-md overflow-hidden relative">

                {/* 1. Left Icon & ID & TYPE */}
                <div className="flex items-center pl-4 pr-4 z-10 bg-slate-900 h-full border-r border-slate-800 min-w-[140px]">
                    {/* DOT LOGIC: Red if Closed/Failed, Green for EVERYTHING else (including connecting) */}
                    <div className={cn("w-2 h-2 rounded-full mr-3 transition-all duration-500 flex-shrink-0",
                        isError ? "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.6)]" : "bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)]"
                    )} />
                    <div className="flex flex-col gap-1">
                        <span className="text-sm font-mono text-white font-bold tracking-tight">{order.orderId}</span>
                        <div className="flex items-center gap-2">
                            {/* ORDER TYPE BADGE */}
                            <span className={cn("text-[9px] uppercase px-1.5 py-0.5 rounded border font-bold", getTypeBadgeStyle(order.details.orderType))}>
                                {order.details.orderType}
                            </span>
                            <span className="text-[10px] text-slate-500 font-medium whitespace-nowrap">{order.details.tokenIn} → {order.details.tokenOut}</span>
                        </div>
                    </div>
                </div>

                {/* 2. The Animated Thread Line */}
                <div className="flex-1 relative flex items-center justify-center overflow-hidden px-2 h-full">
                    {/* Background dashed line */}
                    <div className="absolute w-full h-[1px] border-t border-dashed border-slate-700 top-1/2 -translate-y-1/2" />

                    {/* Animated flowing particle - STOPS explicitly at CONFIRMED or other finished states */}
                    {isConnected && !isFinished && (
                        <motion.div
                            className="absolute top-1/2 -translate-y-1/2 h-1.5 w-12 bg-gradient-to-r from-transparent via-cyan-400 to-transparent blur-[3px] rounded-full"
                            animate={{ left: ['-20%', '120%'] }}
                            transition={{ duration: 1.2, repeat: Infinity, ease: "linear" }}
                        />
                    )}

                    {/* Solid Green Line on Success */}
                    {isSuccess && (
                        <motion.div
                            initial={{ width: "0%" }}
                            animate={{ width: "100%" }}
                            className="absolute top-1/2 -translate-y-1/2 h-[2px] bg-green-500/50 blur-[1px]"
                        />
                    )}

                    {/* DEX Info Display */}
                    {dexInfo && (
                        <motion.div
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="relative z-10 px-4 py-1.5 bg-slate-950 border border-slate-700 rounded-full text-xs text-slate-300 font-mono flex gap-3 shadow-lg"
                        >
                            {/* Only show name if we have one (persisted or new) */}
                            {dexInfo.name && <span className="text-purple-400 font-bold">{dexInfo.name}</span>}

                            <span className="text-slate-500">|</span>
                            <span className="font-semibold text-white">{dexInfo.price}</span>
                        </motion.div>
                    )}
                </div>

                {/* 3. Right Status Box */}
                <div className="flex items-center pr-4 pl-4 z-10 bg-slate-900 h-full border-l border-slate-800 min-w-[160px] justify-between gap-3">
                    <div className={cn(
                        "relative h-10 flex items-center justify-center px-4 rounded-md font-bold font-mono tracking-wide w-full transition-colors duration-300 overflow-hidden",
                        getStatusColor(latestStatus)
                    )}>
                        {/* Bubble Up Animation for Status Text */}
                        <AnimatePresence mode='wait' initial={false}>
                            <motion.span
                                key={latestStatus}
                                initial={{ y: 20, opacity: 0 }}
                                animate={{ y: 0, opacity: 1 }}
                                exit={{ y: -20, opacity: 0 }}
                                transition={{ type: "spring", stiffness: 300, damping: 20 }}
                                className="text-sm block"
                            >
                                {latestStatus}
                            </motion.span>
                        </AnimatePresence>
                    </div>

                    <button
                        onClick={() => onRemove(order.id)}
                        className="text-slate-600 hover:text-red-400 transition-colors p-1 hover:bg-slate-800 rounded"
                    >
                        <XCircle size={20} />
                    </button>
                </div>
            </div>
        </motion.div>
    );
};


// --- Component: Main Application ---
export default function TradingDashboard() {
    const [orders, setOrders] = useState<ActiveOrder[]>([]);
    const [isLoading, setIsLoading] = useState(false);

    // UPDATED: Added orderType
    const [formData, setFormData] = useState<OrderFormData>({
        tokenIn: "SOL",
        tokenOut: "USDC",
        amountIn: 12,
        slippage: 0.01,
        orderType: "market"
    });

    const [isMockMode, setIsMockMode] = useState(false);

    const executeOrder = async () => {
        if (orders.length >= MAX_ACTIVE_ORDERS) {
            alert(`Max active orders (${MAX_ACTIVE_ORDERS}) reached.`);
            return;
        }

        setIsLoading(true);

        try {
            let data: OrderResponse;

            if (isMockMode) {
                // Simulation Logic
                await new Promise(r => setTimeout(r, 600));
                const fakeId = `ORD-${Math.floor(Math.random() * 10000)}`;
                data = {
                    orderId: fakeId,
                    status: "PENDING",
                    websocketUrl: "ws://mock-socket"
                };
            } else {
                const response = await fetch(API_URL, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        orderType: formData.orderType, // UPDATED: Dynamic Type
                        tokenIn: formData.tokenIn,
                        tokenOut: formData.tokenOut,
                        amountIn: Number(formData.amountIn),
                        slippage: Number(formData.slippage)
                    })
                });

                if (!response.ok) throw new Error('API Request failed');
                data = await response.json();

                // Handle relative WS URL
                if (data.websocketUrl && data.websocketUrl.startsWith('/')) {
                    data.websocketUrl = `${WS_URL}${data.websocketUrl}`;
                }
            }

            const newOrder: ActiveOrder = {
                id: data.orderId,
                ...data,
                createdAt: Date.now(),
                details: { ...formData }
            };

            setOrders(prev => [newOrder, ...prev]);

        } catch (error) {
            console.error("Order Failed", error);
            alert("Failed to execute order");
        } finally {
            setIsLoading(false);
        }
    };

    const removeOrder = (id: string) => {
        setOrders(prev => prev.filter(o => o.id !== id));
    };

    const clearAllOrders = () => {
        if (orders.length === 0) return;

        // Optional: Add confirmation dialog
        if (!confirm(`Close all ${orders.length} active connection(s)?`)) return;

        setOrders([]);
    };

    return (
        <div className="min-h-screen bg-slate-950 text-slate-200 font-sans selection:bg-cyan-500/30">

            <div className="fixed inset-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none" />

            <div className="max-w-7xl mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-8 relative z-10 h-screen">

                {/* --- LEFT PANEL --- */}
                <div className="lg:col-span-4 flex flex-col gap-6 pt-10">
                    <div className="mb-6">
                        <h1 className="text-3xl font-bold bg-gradient-to-r from-cyan-400 to-blue-600 bg-clip-text text-transparent flex items-center gap-3">
                            <Cpu className="text-cyan-400" /> Swap Engine
                        </h1>
                        <p className="text-slate-500 mt-2">Execute token swaps & monitor streams.</p>
                    </div>

                    <div className="bg-slate-900/50 backdrop-blur border border-slate-800 p-6 rounded-2xl shadow-xl relative overflow-hidden group">
                        {/* Form Controls */}
                        <div className="absolute inset-0 bg-gradient-to-br from-cyan-500/5 to-purple-500/5 pointer-events-none" />

                        <div className="space-y-6 relative z-10">

                            {/* --- NEW: Order Type Selector --- */}
                            {/* <div>
                                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 block">Order Strategy</label>
                                <div className="grid grid-cols-3 gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
                                    {(['market', 'limit', 'sniper'] as OrderType[]).map((type) => (
                                        <button
                                            key={type}
                                            onClick={() => setFormData({ ...formData, orderType: type })}
                                            className={cn(
                                                "py-2 text-xs font-bold uppercase rounded-md transition-all flex items-center justify-center gap-1.5",
                                                formData.orderType === type
                                                    ? "bg-slate-800 text-cyan-400 shadow-sm border border-slate-700"
                                                    : "text-slate-500 hover:text-slate-300 hover:bg-slate-900"
                                            )}
                                        >
                                            {type === 'market' && <MousePointer2 size={14} />}
                                            {type === 'limit' && <Layers size={14} />}
                                            {type === 'sniper' && <Crosshair size={14} />}
                                            {type}
                                        </button>
                                    ))}
                                </div>
                            </div> */}
                            {/* --- NEW: Order Type Dropdown --- */}
                            <div>
                                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 block">Order Strategy</label>
                                <div className="relative">
                                    <select
                                        value={formData.orderType}
                                        onChange={(e) => setFormData({ ...formData, orderType: e.target.value as OrderType })}
                                        className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-cyan-300 focus:outline-none focus:border-cyan-500 transition-colors font-mono uppercase appearance-none cursor-pointer hover:border-slate-600"
                                    >
                                        <option value="market">Market Execution</option>
                                        <option value="limit">Limit Order</option>
                                        <option value="sniper">Sniper Mode</option>
                                    </select>

                                    {/* Custom Chevron Icon positioned absolutely */}
                                    <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-500">
                                        <ChevronDown size={16} />
                                    </div>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4 items-end">
                                <div>
                                    <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Token In</label>
                                    <input
                                        type="text"
                                        value={formData.tokenIn}
                                        onChange={e => setFormData({ ...formData, tokenIn: e.target.value })}
                                        className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-cyan-300 focus:outline-none focus:border-cyan-500 transition-colors font-mono uppercase"
                                    />
                                </div>
                                <div className="flex justify-center pb-3">
                                    <ArrowRightLeft className="text-slate-600" size={20} />
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Token Out</label>
                                    <input
                                        type="text"
                                        value={formData.tokenOut}
                                        onChange={e => setFormData({ ...formData, tokenOut: e.target.value })}
                                        className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-cyan-300 focus:outline-none focus:border-cyan-500 transition-colors font-mono uppercase"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Amount In</label>
                                <input
                                    type="number"
                                    value={formData.amountIn}
                                    onChange={e => setFormData({ ...formData, amountIn: parseFloat(e.target.value) })}
                                    className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-white focus:outline-none focus:border-cyan-500 font-mono"
                                />
                            </div>

                            <div>
                                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Slippage Tolerance</label>
                                <div className="relative">
                                    <input
                                        type="number"
                                        value={formData.slippage}
                                        step="0.01"
                                        onChange={e => setFormData({ ...formData, slippage: parseFloat(e.target.value) })}
                                        className="w-full bg-slate-950 border border-slate-700 rounded-lg p-3 text-white focus:outline-none focus:border-cyan-500 font-mono"
                                    />
                                    <span className="absolute right-3 top-3 text-slate-500">%</span>
                                </div>
                            </div>

                            <div className="pt-2">
                                <button
                                    onClick={executeOrder}
                                    // FIXED: Using MAX_ACTIVE_ORDERS constant
                                    disabled={isLoading || orders.length >= MAX_ACTIVE_ORDERS}
                                    className="w-full relative overflow-hidden bg-cyan-600 hover:bg-cyan-500 text-white font-bold py-4 rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed group-hover:shadow-[0_0_20px_rgba(8,145,178,0.4)]"
                                >
                                    <span className="relative z-10 flex items-center justify-center gap-2">
                                        {isLoading ? <Activity className="animate-spin" /> : <Send size={18} />}
                                        {isLoading ? "Transmitting..." : "Execute Swap"}
                                    </span>
                                </button>
                            </div>

                            <div className="flex items-center gap-2 mt-4 text-xs text-slate-500 justify-center">
                                <input
                                    type="checkbox"
                                    checked={isMockMode}
                                    onChange={(e) => setIsMockMode(e.target.checked)}
                                    className="accent-cyan-500"
                                />
                                <span>Simulation Mode</span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* --- RIGHT PANEL: THREAD VIEW --- */}
                <div className="lg:col-span-8 flex flex-col h-[calc(100vh-2rem)] pt-10">
                    <div className="mb-6 flex items-center justify-between">
                        <h2 className="text-xl font-bold flex items-center gap-2 text-slate-300">
                            <Layers size={20} className="text-purple-400" />
                            Live Execution Threads
                        </h2>

                        <div className="flex items-center gap-3">
                            <div className="px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-xs font-mono text-slate-500">
                                Connections: <span className="text-cyan-400">{orders.length}</span>/{MAX_ACTIVE_ORDERS}
                            </div>

                            {/* NEW: Clear All Button */}
                            <button
                                onClick={clearAllOrders}
                                disabled={orders.length === 0}
                                className="px-4 py-2 rounded-lg bg-red-600/10 hover:bg-red-600/20 border border-red-500/30 hover:border-red-500/50 text-red-400 hover:text-red-300 text-xs font-bold uppercase transition-all disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-2"
                            >
                                <XCircle size={16} />
                                Clear All
                            </button>
                        </div>
                    </div>

                    <div className="flex-1 overflow-y-auto pr-2 pb-20">
                        <AnimatePresence mode='popLayout'>
                            {orders.length === 0 ? (
                                <motion.div
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    className="h-64 flex flex-col items-center justify-center text-slate-600 border-2 border-dashed border-slate-800 rounded-2xl bg-slate-900/20"
                                >
                                    <Activity size={48} className="mb-4 opacity-20" />
                                    <p>No active threads.</p>
                                </motion.div>
                            ) : (
                                orders.map(order => (
                                    <OrderThread key={order.id} order={order} onRemove={removeOrder} />
                                ))
                            )}
                        </AnimatePresence>
                    </div>
                </div>
            </div>
        </div>
    );
}
