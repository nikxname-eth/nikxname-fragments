import { useEffect } from 'react';
import { checkoutSucceeded, resolveMintedPiece } from '../lib/manifoldCheckout';
import { applyMintTweetOverride } from '../lib/mintTweet';

/**
 * Rewrite Manifold's post-mint Tweet button to Nikxart copy:
 * "I just collected {piece} from @Nikxname on nikxart.xyz via @manifoldxyz"
 */
export function useMintTweetOverride() {
  useEffect(() => {
    const rewriteTweetButtons = () => {
      if (!checkoutSucceeded()) return;

      const pieceNumber = resolveMintedPiece();
      const buttons = document.querySelectorAll<HTMLAnchorElement>('a.checkout-tweet-button');
      const burnoutMint =
        window.location.pathname.replace(/\/$/, '') === '/burnout' &&
        document.querySelector('[data-widget="m-claim-buy-only"][data-id="3488583920"]');
      buttons.forEach((button) => {
        if (!burnoutMint) {
          applyMintTweetOverride(button, pieceNumber);
          return;
        }
        if (button.dataset.nikxartTweet === '1') return;
        button.href =
          'https://twitter.com/intent/tweet?text=' +
          encodeURIComponent('Just collected Burnout by @Nikxname 🐸 on nikxart.xyz via @manifoldxyz') +
          '&url=' +
          encodeURIComponent('https://explore.nikxart.xyz/burnout');
        button.dataset.nikxartTweet = '1';
      });
    };

    const observer = new MutationObserver(rewriteTweetButtons);

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'href'],
    });

    const poll = window.setInterval(rewriteTweetButtons, 500);

    return () => {
      observer.disconnect();
      window.clearInterval(poll);
    };
  }, []);
}