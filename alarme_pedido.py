import sys, os, ctypes, tkinter as tk

u32, mci = ctypes.windll.user32, ctypes.windll.winmm.mciSendStringW
MP3 = os.path.join(os.path.expanduser('~'), 'Desktop', 'toque_ifood.mp3')
txt = open(sys.argv[1], encoding='utf-8').read()

def cmd(s):
    b = ctypes.create_unicode_buffer(64); mci(s, b, 64, 0); return b.value

for _ in range(50): u32.keybd_event(0xAF, 0, 0, 0)  # volume no maximo
cmd(f'open "{MP3}" type mpegvideo alias toque'); cmd('play toque from 0')
u32.GetAsyncKeyState(0x0D)

w = tk.Tk(); w.title('NOVO PEDIDO'); w.configure(bg='#ffe600'); w.attributes('-topmost', True); w.state('zoomed')
def parar(*_):
    cmd('close toque'); w.destroy()
tk.Label(w, text='🍔 NOVO PEDIDO!', font=('Arial', 40, 'bold'), bg='#ffe600').pack(pady=10)
tk.Label(w, text=txt, font=('Arial', 22), bg='white', justify='left', padx=20, pady=15).pack(padx=20, fill='both', expand=True)
tk.Button(w, text='OK, VI O PEDIDO  (ou ENTER)', font=('Arial', 26, 'bold'), bg='#1a9c3e', fg='white', command=parar).pack(pady=15)

def loop():
    if u32.GetAsyncKeyState(0x0D) & 1: return parar()
    if cmd('status toque mode') != 'playing': cmd('play toque from 0')
    w.after(100, loop)
loop(); w.mainloop()
