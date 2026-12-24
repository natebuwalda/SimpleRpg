export const aboutDialog = `
  <dialog class="submenu about" aria-labelledby="about-title">
    <div class="submenu-top">
      <h2 id="about-title">About Simple RPG</h2>
      <form method="dialog"><button>Close</button></form>
    </div>
    <div class="about-story" tabindex="0" aria-label="Creator and studio">
      <h3>About the creator</h3>
      <p><strong>Nate Buwalda</strong> is a longtime software engineer who’s worked on a variety of projects you may or may not have heard of. He’s loved games ever since someone shoved an Atari 2600 joystick into his grubby little hands.</p>
      <p>These days, he’s an avid Game Master for D&amp;D, Werewolf, and Shadowrun.</p>
      <h3>About the studio</h3>
      <p><strong>Junkyard Creations Studios (JYC)</strong> is a one-person shop right now. We use AI to help develop our games because Nate needs to learn how to do that sort of stuff for his day job.</p>
      <p>We make these games for fun and have no plans to sell them. We know AI-assisted development isn’t everyone’s jam, and that’s cool. We hope you enjoy the games either way.</p>
      <aside>
        <img src="${import.meta.env.BASE_URL}sprites/kevin/proud.png" alt="" width="112" height="112">
        <div><h3>Kevin the Gnibble Lord</h3>
        <p>Studio mascot and self-appointed CEO</p>
        <q>Gnibbleland will rise!</q></div>
      </aside>
      <button class="studio-play" data-roster="studio" aria-haspopup="dialog">▶ Watch Kevin build the JYC logo</button>
    </div>
  </dialog>`;

export function playStudioLogo() {
  const dialog = document.createElement('dialog');
  dialog.className = 'submenu studio-logo';
  dialog.setAttribute('aria-label', 'JYC studio animation');
  dialog.innerHTML = `
    <img width="384" height="240" alt="Kevin hauls in the J, dodges a falling Y and gets launched onto the Junkyard Creations Studios logo by a rolling C.">
    <form method="dialog">
      <button type="button">Replay</button>
      <button autofocus>Back to About</button>
    </form>`;
  const image = dialog.querySelector('img')!;
  function play() {
    image.src = `${import.meta.env.BASE_URL}sprites/kevin/jyc.gif`;
  }
  dialog.querySelector('button')!.onclick = play;
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
  play();
}
