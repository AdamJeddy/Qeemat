import { htmlToText, stripHtmlBlocks } from '../htmlText';

describe('HTML-to-text extraction helpers', () => {
  it('drops comments, script/style/template blocks and tags for plain-text matching', () => {
    const html = '<div>No results <!-- hidden --><script>var x = "<b>no</b>";</script><style>.x{}</style><template><p>no</p></template> found</div>';
    expect(htmlToText(html).replace(/\s+/g, ' ').trim()).toBe('No results found');
  });

  it('handles closing tags with whitespace or attributes', () => {
    const html = 'Before<script\ttype="text/javascript">no</script\t\n bar><style>no</style x>After';
    expect(htmlToText(html).replace(/\s+/g, ' ').trim()).toBe('Before After');
    expect(stripHtmlBlocks(html, ['script']).replace(/\s+/g, ' ').trim()).toBe('Before <style>no</style x>After');
  });

  it('keeps non-block markup for grid readers without reconstructing tags', () => {
    const html = '<div id="hits"><a href="/p">Item <b>one</b></a><template id="hits">Empty</template></div>';
    expect(stripHtmlBlocks(html, ['template'])).toContain('<a href="/p">Item <b>one</b></a>');
    expect(stripHtmlBlocks(html, ['template'])).not.toContain('Empty');
    expect(htmlToText('<div>Item <scr<script>ipt>alert(1)</script></div>')).not.toContain('<script');
  });
});
