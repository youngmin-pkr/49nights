/** 넓은 화면에서는 게임을 iPhone 14와 같은 390×844 화면의 스마트폰 안에 보여준다. 휴대폰에서는 전체 화면이다. */
export const PHONE_CSS = `
#device{display:contents}#device .status{display:none}
#root{container-type:size;container-name:screen}
@media(min-width:600px) and (min-height:480px){
#device{display:block;position:fixed;top:50%;left:50%;margin:-434px 0 0 -207px;width:390px;height:844px;padding:12px;box-sizing:content-box;border-radius:62px;background:#09090c;box-shadow:0 0 0 2px #55525e,0 0 0 5px #1b1a20,0 0 0 6px #3b3944,0 34px 90px #000b;transform:scale(var(--fit,1))}
#device:before,#device:after{content:'';position:absolute;z-index:-1;background:#34323c;border-radius:3px}
#device:before{left:-9px;top:178px;width:4px;height:62px;box-shadow:0 78px #34323c,0 -62px 0 -14px #34323c}
#device:after{right:-9px;top:214px;width:4px;height:98px}
#root{--top:58px;--foot:34px;width:390px;height:844px;max-height:none;border-radius:50px;box-shadow:none}
#device .status{display:flex;justify-content:space-between;align-items:center;position:absolute;z-index:30;left:12px;top:12px;width:390px;height:54px;padding:4px 30px 0 44px;box-sizing:border-box;pointer-events:none;color:#fff;font:600 16px system-ui;text-shadow:0 0 5px #0008}
#device .status:before{content:'';position:absolute;left:50%;top:11px;width:122px;height:35px;margin-left:-61px;border-radius:20px;background:#000}
#device .status:after{content:'';position:absolute;left:50%;top:826px;width:136px;height:5px;margin-left:-68px;border-radius:3px;background:#fffc}
}`;

export const PHONE_JS = `
{let d=document.createElement('div'),st=document.createElement('div');d.id='device';st.className='status';st.setAttribute('aria-hidden','true')
st.innerHTML='<span></span><svg width="66" height="14" viewBox="0 0 66 14" fill="currentColor"><rect y="9" width="3" height="4" rx="1"/><rect x="5" y="6" width="3" height="7" rx="1"/><rect x="10" y="3" width="3" height="10" rx="1"/><rect x="15" width="3" height="13" rx="1"/><path d="M31 13l-2.6-3a4 4 0 0 1 5.2 0Zm-4.5-5.200a7 7 0 0 1 9 0l1.500-1.700a9 9 0 0 0-12 0Zm-3-3.500a12 12 0 0 1 15 0L40 2.600a14 14 0 0 0-18 0Z"/><rect x="42.500" y="1" width="19" height="11.500" rx="3.500" fill="none" stroke="currentColor" opacity=".5"/><rect x="44.500" y="3" width="13" height="7.500" rx="2"/><rect x="63" y="5" width="1.800" height="4" rx=".9" opacity=".5"/></svg>'
root.before(d);d.append(root,st)
let fit=()=>{d.style.setProperty('--fit',Math.min(1,(innerHeight-28)/880));let n=new Date();st.firstChild.textContent=n.getHours()+':'+String(n.getMinutes()).padStart(2,'0')}
fit();addEventListener('resize',fit);setInterval(fit,20000)}
`;
