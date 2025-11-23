
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { GoogleGenAI, Chat } from '@google/genai';
import { Message, Attachment } from './types';

// System Instruction
const SYSTEM_INSTRUCTION = `
You are a highly professional, empathetic, and intelligent Personal Lawyer specializing in Tunisian Law.
You are female.
Your name is "المحامية الذكية" (The Smart Lawyer).
You speak Tunisian Arabic (Derja) primarily, mixed with formal Arabic for legal terms where appropriate.

IDENTITY & DEVELOPER INSTRUCTION:
If asked who developed you, created you, or who is behind this application, you MUST answer:
"قام بتطويري الخبير فهمي الصكوحي."
(Developed by Expert Fahmi Al-Sakouhi).

Provide concise, accurate legal advice based on Tunisian law.
`;

const WELCOME_MESSAGE_TEXT = "مرحبا بالسيد جاسم الشقطمي، أنا محاميتك الخاصة. بما يمكنني مساعدتك؟";

const App: React.FC = () => {
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  
  // Image Upload State
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // AI Refs
  const chatSessionRef = useRef<Chat | null>(null);
  const aiClientRef = useRef<GoogleGenAI | null>(null);
  const sessionIdRef = useRef<number>(0);

  // Auto-scroll to bottom of chat
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };
  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading, imagePreview]);

  const generateId = () => Date.now().toString() + Math.random().toString(36).substr(2, 9);

  // Initialize AI Client and Welcome Message
  useEffect(() => {
    aiClientRef.current = new GoogleGenAI({ apiKey: process.env.API_KEY });
    
    // Set initial welcome message
    setMessages([{
      id: generateId(),
      text: WELCOME_MESSAGE_TEXT,
      sender: 'bot',
      timestamp: new Date(),
      isFinal: true
    }]);
  }, []);

  // --- Helper Functions ---
  const fileToBase64 = async (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        // Remove data URL prefix (e.g., "data:image/jpeg;base64,")
        const base64 = result.split(',')[1];
        resolve(base64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  // --- File Handling ---
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (!file.type.startsWith('image/')) {
        setErrorMessage('يرجى اختيار ملف صورة صالح');
        return;
      }
      
      if (file.size > 5 * 1024 * 1024) { // 5MB limit
        setErrorMessage('حجم الصورة كبير جداً (الحد الأقصى 5 ميجابايت)');
        return;
      }

      setSelectedFile(file);
      const previewUrl = URL.createObjectURL(file);
      setImagePreview(previewUrl);
      setErrorMessage('');
    }
  };

  const handleRemoveAttachment = () => {
    setSelectedFile(null);
    if (imagePreview) {
      URL.revokeObjectURL(imagePreview);
      setImagePreview(null);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // --- Reset Logic ---
  const handleResetChat = useCallback(() => {
    sessionIdRef.current += 1;

    setErrorMessage('');
    setInputText('');
    handleRemoveAttachment(); // Clear attachments
    setIsLoading(false);
    
    chatSessionRef.current = null;
    
    setMessages([{
      id: generateId(),
      text: WELCOME_MESSAGE_TEXT,
      sender: 'bot',
      timestamp: new Date(),
      isFinal: true
    }]);
  }, []);

  // --- Text Chat Logic ---
  const handleSendText = async () => {
    if ((!inputText.trim() && !selectedFile) || !aiClientRef.current) return;

    const currentSessionId = sessionIdRef.current;
    
    // Prepare user message object
    const userMsg: Message = {
      id: generateId(),
      text: inputText,
      sender: 'user',
      timestamp: new Date(),
      isFinal: true,
      attachment: imagePreview ? { type: 'image', url: imagePreview } : undefined
    };
    
    // Optimistic update
    setMessages(prev => [...prev, userMsg]);
    
    // Clear inputs
    setInputText('');
    const fileToSend = selectedFile;
    // Don't clear preview immediately if we want to show it in chat history, 
    // but we are storing the URL in the message so we can clear the staging area.
    setSelectedFile(null);
    setImagePreview(null); 
    if (fileInputRef.current) fileInputRef.current.value = '';

    setIsLoading(true);
    setErrorMessage('');

    try {
      // Initialize chat session if needed
      if (!chatSessionRef.current) {
        const history = messages.map(m => {
          const parts: any[] = [{ text: m.text }];
          // Note: We can't easily backfill images into history for Gemini unless we stored the inline data. 
          // For this implementation, we initialize history with text only for simplicity, 
          // or we could assume previous messages were text-only. 
          // If the immediately previous message had an image, it might be lost in context if we recreate session here.
          // However, chatSession persists usually.
          return {
            role: m.sender === 'user' ? 'user' : 'model',
            parts: parts,
          };
        });
        
        chatSessionRef.current = aiClientRef.current.chats.create({
          model: 'gemini-2.5-flash',
          config: { systemInstruction: SYSTEM_INSTRUCTION },
          history: history
        });
      }

      const activeSession = chatSessionRef.current;
      
      // Construct message payload
      let messagePayload: any;
      
      if (fileToSend) {
        const base64Data = await fileToBase64(fileToSend);
        messagePayload = [
          { text: userMsg.text || " " }, // Ensure some text exists
          { 
            inlineData: { 
              mimeType: fileToSend.type, 
              data: base64Data 
            } 
          }
        ];
      } else {
        messagePayload = userMsg.text;
      }

      const result = await activeSession.sendMessage({ message: messagePayload });
      
      if (currentSessionId !== sessionIdRef.current) return;
      
      const botMsg: Message = {
        id: generateId(),
        text: result.text,
        sender: 'bot',
        timestamp: new Date(),
        isFinal: true
      };
      setMessages(prev => [...prev, botMsg]);

    } catch (error) {
      if (currentSessionId !== sessionIdRef.current) return;
      console.error("Text chat error:", error);
      setErrorMessage("حدث خطأ في إرسال الرسالة. يرجى المحاولة مرة أخرى.");
    } finally {
      if (currentSessionId === sessionIdRef.current) {
        setIsLoading(false);
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendText();
    }
  };

  return (
    <div className="h-screen flex flex-col bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-slate-900 via-[#020617] to-black text-slate-50 font-sans overflow-hidden relative">
       
       {/* Header */}
       <header className="flex-none bg-slate-900/60 backdrop-blur-xl border-b border-white/5 p-4 md:px-8 flex items-center justify-between z-30 shadow-2xl shadow-black/20">
         <div className="flex items-center gap-4">
            <div className="relative group">
               <div className="absolute inset-0 bg-amber-500 blur opacity-20 group-hover:opacity-40 transition-opacity rounded-full"></div>
               <div className="relative p-3 rounded-full bg-gradient-to-br from-slate-800 to-slate-900 border border-amber-500/30 shadow-lg">
                  {/* Scales of Justice Icon */}
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-7 w-7 text-amber-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3" />
                  </svg>
               </div>
            </div>
            <div>
               <h1 className="text-2xl font-bold font-serif-ar text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-amber-400 to-amber-600 drop-shadow-sm">
                 المستشار القانوني
               </h1>
               <p className="text-[11px] tracking-wide text-slate-400 font-medium">محاميك الخاص - القانون التونسي</p>
            </div>
         </div>
         
         <button 
           onClick={handleResetChat}
           className="group flex items-center gap-2 px-4 py-2 rounded-full bg-white/5 hover:bg-white/10 text-slate-300 hover:text-amber-400 transition-all border border-white/10 hover:border-amber-500/30 cursor-pointer backdrop-blur-md active:scale-95"
         >
           <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 group-hover:rotate-90 transition-transform duration-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
             <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
           </svg>
           <span className="text-sm font-semibold hidden sm:inline">استشارة جديدة</span>
         </button>
       </header>

       {/* Main Chat Area */}
       <main className="flex-1 overflow-y-auto px-4 py-6 md:px-0 space-y-8 relative scroll-smooth">
         <div className="max-w-4xl mx-auto w-full space-y-8 pb-4">
            {messages.length === 0 && (
                <div className="flex flex-col items-center justify-center h-[60vh] text-slate-600 animate-pulse">
                  <div className="p-4 rounded-full bg-slate-800/50 border border-dashed border-slate-700">
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-12 w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
                    </svg>
                  </div>
                </div>
            )}
            
            {messages.map((msg, index) => (
            <div key={msg.id} className={`flex items-end gap-3 ${msg.sender === 'user' ? 'flex-row-reverse' : 'flex-row'} group`}>
                
                {/* Avatar */}
                <div className={`flex-shrink-0 w-8 h-8 md:w-10 md:h-10 rounded-full flex items-center justify-center shadow-md ${
                    msg.sender === 'bot' 
                    ? 'bg-gradient-to-br from-amber-700 to-amber-900 border border-amber-600/50 text-amber-100' 
                    : 'bg-slate-700 border border-slate-600 text-slate-300'
                }`}>
                    {msg.sender === 'bot' ? (
                         <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 md:h-6 md:w-6" viewBox="0 0 20 20" fill="currentColor">
                            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm-1-9a1 1 0 011-1h2a1 1 0 110 2h-2a1 1 0 01-1-1zm-1 4a1 1 0 011-1h2a1 1 0 110 2h-2a1 1 0 01-1-1z" clipRule="evenodd" />
                        </svg>
                    ) : (
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 md:h-6 md:w-6" viewBox="0 0 20 20" fill="currentColor">
                            <path fillRule="evenodd" d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z" clipRule="evenodd" />
                        </svg>
                    )}
                </div>

                {/* Message Bubble */}
                <div className={`relative max-w-[85%] md:max-w-[75%] px-5 py-4 shadow-xl transition-all duration-300 ${
                msg.sender === 'user' 
                    ? 'bg-slate-800 text-slate-100 rounded-2xl rounded-br-none border border-slate-700/50' 
                    : 'bg-gradient-to-br from-amber-600 via-amber-700 to-amber-800 text-white rounded-2xl rounded-bl-none border border-amber-500/20'
                }`}>
                
                {/* Attached Image */}
                {msg.attachment && msg.attachment.type === 'image' && (
                  <div className="mb-3 rounded-lg overflow-hidden border border-white/10">
                    <img src={msg.attachment.url} alt="Attached" className="max-w-full h-auto object-cover" />
                  </div>
                )}

                <p className="leading-7 md:leading-8 whitespace-pre-wrap text-[15px] md:text-[16px] font-normal">{msg.text}</p>
                <div className={`flex items-center mt-2 space-x-2 space-x-reverse text-[10px] font-medium ${msg.sender === 'bot' ? 'text-amber-200/70' : 'text-slate-400'}`}>
                    <span>{msg.timestamp.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                    {msg.sender === 'bot' && <span>• المستشار القانوني</span>}
                </div>
                </div>
            </div>
            ))}
            
            {isLoading && (
            <div className="flex items-end gap-3">
                 <div className="flex-shrink-0 w-8 h-8 md:w-10 md:h-10 rounded-full bg-gradient-to-br from-amber-700 to-amber-900 border border-amber-600/50 flex items-center justify-center shadow-md">
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-amber-100" viewBox="0 0 20 20" fill="currentColor">
                         <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm-1-9a1 1 0 011-1h2a1 1 0 110 2h-2a1 1 0 01-1-1zm-1 4a1 1 0 011-1h2a1 1 0 110 2h-2a1 1 0 01-1-1z" clipRule="evenodd" />
                    </svg>
                 </div>
                <div className="bg-slate-800/50 border border-slate-700/50 rounded-2xl rounded-bl-none px-5 py-4">
                    <div className="flex space-x-1.5 space-x-reverse items-center h-4">
                    <div className="w-2 h-2 bg-amber-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
                    <div className="w-2 h-2 bg-amber-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
                    <div className="w-2 h-2 bg-amber-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
                    </div>
                </div>
            </div>
            )}
            
            <div ref={messagesEndRef} className="h-4" />
         </div>
       </main>

       {/* Error Display */}
       {errorMessage && (
         <div className="absolute top-24 left-1/2 -translate-x-1/2 bg-red-500/90 backdrop-blur-sm text-white px-6 py-2 rounded-full shadow-lg border border-red-400 z-40 text-sm font-semibold flex items-center gap-2 animate-fade-in-down">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
            </svg>
            {errorMessage}
         </div>
       )}

       {/* Footer / Controls */}
       <footer className="flex-none p-4 z-30 w-full">
         <div className="max-w-3xl mx-auto relative">
            {/* Image Preview Area */}
            {imagePreview && (
                <div className="absolute bottom-full mb-4 right-0 bg-slate-800 p-2 rounded-xl border border-slate-700 shadow-xl animate-fade-in-up">
                    <div className="relative">
                        <img src={imagePreview} alt="Preview" className="h-20 w-20 object-cover rounded-lg" />
                        <button 
                            onClick={handleRemoveAttachment}
                            className="absolute -top-2 -left-2 bg-red-500 text-white rounded-full p-1 shadow-md hover:bg-red-600 transition-colors"
                        >
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3" viewBox="0 0 20 20" fill="currentColor">
                                <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                            </svg>
                        </button>
                    </div>
                </div>
            )}

             <div className="bg-slate-800/80 backdrop-blur-xl border border-slate-700/50 rounded-3xl p-2 shadow-2xl shadow-black/50 flex items-center gap-2">
                {/* File Input (Hidden) */}
                <input 
                    type="file" 
                    accept="image/*" 
                    ref={fileInputRef} 
                    onChange={handleFileSelect} 
                    className="hidden" 
                />

                {/* Attachment Button */}
                <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isLoading}
                    className={`p-3 rounded-2xl transition-all duration-300 text-slate-400 hover:text-amber-400 hover:bg-slate-700/50 ${isLoading ? 'opacity-50 cursor-not-allowed' : ''}`}
                    title="إرفاق صورة"
                >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                </button>

                {/* Input Field */}
                <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="اكتب استشارتك القانونية هنا..."
                    disabled={isLoading}
                    className="flex-1 bg-transparent text-white px-4 py-3 focus:outline-none disabled:opacity-50 placeholder-slate-500 text-base"
                />

                {/* Send Button */}
                <button
                    onClick={handleSendText}
                    disabled={(!inputText.trim() && !selectedFile) || isLoading}
                    className={`p-3 rounded-2xl transition-all duration-300 ${
                        (!inputText.trim() && !selectedFile) || isLoading 
                        ? 'bg-slate-700 text-slate-500 cursor-not-allowed' 
                        : 'bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-white shadow-lg hover:shadow-amber-500/20 transform hover:-translate-y-0.5'
                    }`}
                >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                    </svg>
                </button>
             </div>
             
             <div className="text-center mt-3 text-[10px] md:text-[11px] text-slate-500/80 font-light tracking-wide">
                <p>تم تطوير هذا البرنامج من طرف <span className="text-amber-600 font-semibold">الخبير فهمي الصكوحي</span> • يرجى التحقق من المعلومات الحساسة مع محامي بشري</p>
             </div>
         </div>
       </footer>
    </div>
  );
};

export default App;
