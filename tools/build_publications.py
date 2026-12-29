#!/usr/bin/env python3
"""Build publication, patent, project, team, teaching (including competitions), and news content, BibTeX, and site search."""
import html
import json
import re
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from html.parser import HTMLParser
from pathlib import Path
from string import Template
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data/publications.json'
NAV_SCRIPT_VERSION = '20261124-smartcar-guide'
AIC_RESULTS_SLUG = 'ai-for-industry-challenge-results'
AIC_RESULTS_TITLE = 'AI for Industry Challenge Results'
CNC_COMPETITION_SLUG = 'vocational-skills-2027'
CAR_RACE_SLUG = 'national-intelligent-car-race'
CAR_RACE_TITLE = 'Dragon Gate Leap · 鲤跃龙门专项备赛'
MOTOR_SELECTION_SLUG = 'motor-selection'
MOTOR_SELECTION_ROUTE = f'teaching/automatic-control/{MOTOR_SELECTION_SLUG}'
MOTOR_SELECTION_TITLE = 'Motor Selection · 电机选型'
MOTOR_PURCHASE_VERSION = '20261212-motor-sizing-labels'
CONTROL_COURSE_ROUTE = 'teaching/automatic-control'
CONTROL_LECTURE_TEMPLATE = 'automatic-control-lecture'
LECTURE_NOTES_VERSION = '20261211-multiple-lectures'
READING_ROUTE = 'teaching/reading'
READING_DETAIL_ROUTE = f'{READING_ROUTE}/note'
VITACLEAP_ROUTE = f'{READING_ROUTE}/vitacleap'
VITACLEAP_SOURCE = 'vitacleap-manual'
JOURNAL_GUIDE_SLUG = 'robotics-journal-guide'
JOURNAL_GUIDE_ROUTE = f'{READING_ROUTE}/{JOURNAL_GUIDE_SLUG}'
JOURNAL_GUIDE_TITLE = '机器人期刊投稿指南'
READING_TITLE = 'Recent Reads'
READING_DESCRIPTION = 'Papers and articles I’ve been thinking about.'
PCB_COURSE_ROUTE = 'teaching/pcb-design'
PCB_PRACTICES = {
    'led-indicator-board': (
        'PCB Mini Lab · STM32 柔性传感器采集板设计',
        'Altium Designer troubleshooting and soldering notes for a two-layer PCB that acquires flexible sensor signals using an STM32 microcontroller.',
        'pcb-mini-lab',
    ),
    'motor-drive-control-board': (
        'PCB Mini Lab · 电机驱动与主控一体板设计',
        'A PCB mini lab on integrating a microcontroller and two motor drive channels for an intelligent car.',
        'pcb-motor-drive-lab',
    ),
    'raspberry-pi-usb-expansion-board': (
        'PCB Mini Lab · 树莓派多端口 USB 扩展板设计',
        'A PCB mini lab on designing a multi-port USB expansion board for Raspberry Pi.',
        'pcb-usb-expansion-lab',
    ),
}
COURSES = {
    'dexterous-hands': ('Technology and Applications of Dexterous Robotic Hands', '机器人灵巧手技术及应用'),
    'robotics-applications': ('Robotics and Applications', '机器人学及应用'),
    'automatic-control': ('Principles of Automatic Control', '自动控制原理'),
    'robot-vision': ('Robot Vision', '机器人视觉'),
    'machine-learning': ('Machine Learning', '机器学习'),
    'mechanical-design': ('Mechanical Design', '机械设计'),
    'pcb-design': ('PCB Design', '印制电路板设计'),
}
CONTENTS_SOURCES = COURSES.keys() | {f'pcb-{lab}' for lab in PCB_PRACTICES} | {
    MOTOR_SELECTION_SLUG, CAR_RACE_SLUG, CNC_COMPETITION_SLUG, AIC_RESULTS_SLUG, VITACLEAP_SOURCE, JOURNAL_GUIDE_SLUG,
}
CONTENTS_VERSION = '20261211-shared-contents'
esc = html.escape


class PageContentsParser(HTMLParser):
    """Read directory entries from section headings and explicitly labeled anchors."""

    def __init__(self):
        super().__init__()
        self.entries = []
        self.section_anchors = {}
        self.group_titles = {}
        self.heading = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        anchor = attrs.get('id')
        if not anchor:
            return
        heading_id = attrs.get('aria-labelledby')
        if tag in {'section', 'article'} and heading_id:
            self.section_anchors[heading_id] = anchor
        if 'data-contents-exclude' in attrs:
            return
        if attrs.get('data-contents-group'):
            self.group_titles[anchor] = attrs['data-contents-group']
        label = attrs.get('data-contents-label')
        subsection = tag == 'h3' or 'data-contents-subsection' in attrs
        if label:
            self.entries.append((anchor, label, subsection))
        elif tag in {'h2', 'h3'}:
            self.heading = (tag, anchor, [])

    def handle_data(self, data):
        if self.heading:
            self.heading[2].append(data)

    def handle_endtag(self, tag):
        if self.heading and self.heading[0] == tag:
            _, anchor, parts = self.heading
            self.entries.append((anchor, ' '.join(''.join(parts).split()), tag == 'h3'))
            self.heading = None


def with_page_contents(content, title):
    parser = PageContentsParser()
    parser.feed(content)
    parser.close()
    groups = []
    for anchor, label, subsection in parser.entries:
        target = parser.section_anchors.get(anchor, anchor)
        link = f'<a href="#{esc(target)}">{esc(label)}</a>'
        if anchor in parser.group_titles:
            # A directory-only heading groups pages without adding a heading to the printed sheet.
            groups.append((None, [link], parser.group_titles[anchor]))
        elif subsection and groups:
            groups[-1][1].append(link)
        else:
            groups.append((link, [], None))
    if not groups:
        raise ValueError('A page with a chapter directory must have at least one entry.')
    items = []
    for link, children, group_title in groups:
        nested = '<ul>' + ''.join(f'<li>{child}</li>' for child in children) + '</ul>' if children else ''
        if group_title:
            items.append(f'              <li><details class="contents-group" open><summary>{esc(group_title)}</summary>{nested}</details></li>')
        else:
            items.append(f'              <li>{link}{nested}</li>')
    item_markup = '\n'.join(items)
    return f'''      <div class="page-with-contents">
        <nav class="page-contents" aria-label="{esc(title)}">
          <details open data-page-contents>
            <summary>{esc(title)}</summary>
            <ul>
{item_markup}
            </ul>
          </details>
        </nav>
        <div class="page-contents-body">
{content.rstrip()}
        </div>
      </div>'''


class SearchTextParser(HTMLParser):
    """Collect actual page section text for search."""

    VOID_TAGS = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
                 'link', 'meta', 'param', 'source', 'track', 'wbr'}
    SECTION_IDS = {'contact', 'research-interests', 'news', 'competitions', 'team', 'teaching',
                   AIC_RESULTS_SLUG, CAR_RACE_SLUG, CNC_COMPETITION_SLUG, MOTOR_SELECTION_SLUG} | COURSES.keys() | PCB_PRACTICES.keys()

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.blocks = {}
        self.active = None
        self.depth = 0
        self.ignored_depth = 0

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if self.active is None:
            block = None
            if tag == 'section' and 'hidden' not in attrs:
                if attrs.get('id') in self.SECTION_IDS:
                    block = attrs['id']
                elif 'biography' in attrs.get('class', '').split():
                    block = 'about'
            if block:
                self.active = block
                self.blocks.setdefault(block, [])
                self.depth = 1
        elif tag not in self.VOID_TAGS:
            self.depth += 1
            if tag in {'script', 'style'} or self.ignored_depth:
                self.ignored_depth += 1

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in self.VOID_TAGS:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if self.active is None or tag in self.VOID_TAGS:
            return
        if self.ignored_depth:
            self.ignored_depth -= 1
        self.depth -= 1
        if self.depth == 0:
            self.active = None

    def handle_data(self, data):
        if self.active is not None and not self.ignored_depth:
            self.blocks[self.active].append(data)


def search_index(papers, reviews, patents, projects, homepage, news_content, competitions_content, team_content, teaching_content, control_lectures):
    """Use one shared index on the homepage and all publication detail pages."""
    entries = []
    for paper in papers:
        terms = []
        for field in ('title', 'authors', 'marker', 'venue', 'year', 'doi',
                      'summary', 'abstract', 'type', 'status'):
            value = paper.get(field)
            if value:
                if isinstance(value, list):
                    terms.extend(str(item) for item in value)
                else:
                    terms.append(str(value))
        entries.append({
            'title': paper['title'],
            'text': ' '.join(terms + ['论文 发表 文献 研究成果 作者 摘要']
                             + (['李森'] if 'Sen Li' in paper['authors'] else [])),
            'description': ', '.join(paper['authors']) + ' · ' + paper['venue'] + ' · ' + str(paper['year']),
            'url': 'publications/' + paper['id'] + '/',
            'kind': 'Publication',
        })

    for paper in reviews:
        description = ('Authors: ' + ', '.join(paper['authors']) if paper.get('authors')
                       else 'Co-authors: ' + '; '.join(paper['co_authors']))
        if paper.get('corresponding_author'):
            description += ' · Corresponding author: ' + paper['corresponding_author']
        description += ' · Submitted to ' + paper['journal']
        description += ' · Under Review'
        entries.append({
            'title': paper['title'],
            'text': description + ' 在审 投稿 论文 稿件 通讯作者 共同作者'
                    + (' 李森' if 'Sen Li' in paper.get('authors', paper.get('co_authors', [])) else ''),
            'description': description,
            # Search stays on public metadata; private workspace URLs are not indexed.
            'url': ('publications/' + paper['id'] + '/'
                    if has_public_review_page(paper)
                    else 'publications/#' + paper['id']),
            'kind': 'Under Review',
        })

    for patent in patents:
        description = ('发明人：' + '、'.join(patent['inventors'])
                       + ' · ' + patent['type'] + '（' + patent['status'] + '）')
        entries.append({
            'title': patent['title'],
            'text': description + ' 专利 发明 申请 Patents Patent application'
                    + (' Sen Li' if '李森' in patent['inventors'] else ''),
            'description': description,
            'url': 'publications/#' + patent['id'],
            'kind': 'Patent Application',
        })

    for project in projects:
        parts = [project['program'], project['status']]
        parts.extend(['项目经费：' + str(project['funding_wan_cny']) + '万元',
                      project_role(project)])
        if project.get('contribution'):
            parts.append(project['contribution'])
        description = ' · '.join(parts)
        entries.append({
            'title': project['title'],
            'text': description + ' 李森 Sen Li 科研项目 Research Projects',
            'description': description,
            'url': 'publications/#' + project['id'],
            'kind': 'Research Project',
        })

    parser = SearchTextParser()
    parser.feed(homepage)
    parser.feed(news_content)
    parser.feed(competitions_content)
    parser.feed(team_content)
    parser.feed(teaching_content)
    parser.close()
    sections = (
        ('about', 'About SenseDex Lab · 实验室简介', 'About', '简介 关于 履历 教育 经历 科研 项目'),
        ('research-interests', 'Research Interests', 'Research', '研究方向 研究兴趣'),
        ('contact', 'Contact · 联系方式', 'Contact', '联系 联系方式 邮箱 邮件 地址 办公室'),
        ('competitions', 'Student Competitions · 指导学生竞赛', 'Teaching',
         '比赛 竞赛 学生 团队 指导教师 成果 图片 数控机床装调与技术改造 吴雨清 宗德宁 邝伟源 魏胜 李森 全国大学生智能汽车竞赛'),
        (CNC_COMPETITION_SLUG, 'CNC 2027 · 数控机床装调与技术改造', 'Teaching', '职业院校技能大赛 FANUC 数控机床'),
        (CAR_RACE_SLUG, CAR_RACE_TITLE, 'Teaching', '全国大学生智能汽车竞赛 智能车 备赛 赛题'),
        (MOTOR_SELECTION_SLUG, MOTOR_SELECTION_TITLE, 'Teaching', '自动控制 电机 关节 轮毂 扭矩 转速 轮腿机器人'),
        ('news', 'News · 最新动态', 'News', '新闻 动态 消息'),
        (AIC_RESULTS_SLUG, AIC_RESULTS_TITLE, 'News', 'AIC 资格赛 决赛 排名 成绩'),
        ('team', 'Team · 团队', 'Team', '团队 成员 实验室 合作者 合作 collaborators affiliation'),
        ('teaching', 'Teaching', 'Teaching', '教学 课程 授课 责任教师'),
    ) + tuple(
        (slug, title, 'Teaching', '教学 PCB 印制电路板 实践')
        for slug, (title, _, _) in PCB_PRACTICES.items()
    ) + tuple(
        (slug, f'{title} · {title_zh}', 'Teaching', f'教学 课程 {title_zh}')
        for slug, (title, title_zh) in COURSES.items()
    )
    for block, title, kind, keywords in sections:
        # Preserve words and punctuation across inline links in the biography.
        separator = '' if block == 'about' else ' '
        text = ' '.join(separator.join(parser.blocks.get(block, [])).split())
        if not text:
            if block == 'research-interests':
                continue
            raise ValueError('Missing site search content: ' + block)
        description = text
        if block == 'contact':
            emails = re.findall(r'[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}', text)
            if emails:
                description = ' · '.join(emails) + ' · ' + text
        if block in COURSES or block in {CAR_RACE_SLUG, CNC_COMPETITION_SLUG}:
            url = 'teaching/' + block + '/'
        elif block == MOTOR_SELECTION_SLUG:
            url = f'{MOTOR_SELECTION_ROUTE}/'
        elif block in PCB_PRACTICES:
            url = f'{PCB_COURSE_ROUTE}/{block}/'
        elif block == AIC_RESULTS_SLUG:
            url = f'news/{block}/'
        elif block == 'competitions':
            url = 'teaching/#competitions'
        else:
            url = block + '/' if block in {'news', 'team', 'teaching'} else '#' + block
        entry = {'title': title, 'text': text + ' ' + keywords, 'description': description,
                 'url': url, 'kind': kind}
        entries.append(entry)
    for lecture in control_lectures:
        description = lecture.get('description') or f"Lecture slides and personal notes for {lecture['title']}."
        entries.append({
            'title': f"{lecture['label']} · {lecture['titleZh']}",
            'text': f"{description} Principles of Automatic Control 自动控制原理 授课 课件 {lecture['titleZh']}",
            'description': description,
            'url': f"{CONTROL_COURSE_ROUTE}/{lecture['slug']}/",
            'kind': 'Teaching',
        })
    return entries


def author_legend():
    return ('<p class="author-legend"><span># Equal contribution</span>'
            ' <span aria-hidden="true">·</span> <span>* Corresponding author</span></p>')


def authors(paper):
    names = []
    for name in paper['authors']:
        rendered = '<strong>Sen Li</strong>' if name == 'Sen Li' else esc(name)
        symbols, labels = [], []
        if name in paper.get('equal_contributors', []):
            symbols.append('#')
            labels.append('Equal contribution')
        if name in paper.get('corresponding_authors', []):
            symbols.append('*')
            labels.append('Corresponding author')
        if symbols:
            label = esc('; '.join(labels))
            rendered += (f'<sup class="author-marker" title="{label}" aria-label="{label}">'
                         + ''.join(symbols) + '</sup>')
        names.append(rendered)
    if paper.get('author_conjunction') and len(names) > 1:
        return ', '.join(names[:-1]) + (', and ' if len(names) > 2 else ' and ') + names[-1]
    return ', '.join(names)


def citation(paper):
    parts = [f'<cite>{esc(paper["venue"])}</cite>']
    if paper.get('volume'):
        parts.append('vol. ' + esc(str(paper['volume'])))
    if paper.get('number'):
        parts.append('no. ' + esc(str(paper['number'])))
    if paper.get('pages'):
        parts.append('pp. ' + esc(paper['pages'].replace('--', '–')))
    if paper.get('article_number'):
        parts.append('article ' + esc(str(paper['article_number'])))
    parts.append(str(paper['year']))
    if paper['status'] != 'Published':
        parts.append(esc(paper['status']))
    return ', '.join(parts) + '.'


def bibtex(paper):
    kind = 'inproceedings' if paper['type'] == 'Conference Paper' else 'article'
    key = re.sub(r'[^A-Za-z0-9]', '', paper['authors'][0].split()[-1] + str(paper['year']) + paper['marker'])
    tex = lambda value: str(value).replace('&', r'\&').replace('%', r'\%')
    fields = {'title': '{' + tex(paper['title']) + '}',
              'author': ' and '.join(tex(name) for name in paper['authors']),
              'booktitle' if kind == 'inproceedings' else 'journal': tex(paper['venue']),
              'year': str(paper['year'])}
    for name in ('volume', 'number', 'pages', 'doi'):
        if paper.get(name):
            fields[name] = tex(paper[name]).replace('–', '--')
    if paper.get('article_number'):
        fields['pages'] = str(paper['article_number'])
    fields['url'] = paper['paper']
    if paper['status'] != 'Published':
        fields['note'] = tex(paper['status'])
    return '@' + kind + '{' + key + ',\n' + ',\n'.join(
        '  ' + k + ' = {' + v + '}' for k, v in fields.items()) + '\n}\n'


def image(paper, prefix, lazy=True, preview=False):
    if preview and paper.get('overview_image'):
        # Overview collages are separate from the original detail-page media.
        paper = {**paper, 'image': paper['overview_image'],
                 'image_width': paper['overview_width'],
                 'image_height': paper['overview_height'],
                 'image_alt': paper['overview_alt']}
    if not paper.get('image'):
        return ('<div class="publication-placeholder">'
                '<span>Image / video coming soon</span>'
                '<span lang="zh-CN">论文图片或视频待补充</span></div>')
    attrs = ' loading="lazy"' if lazy else ''
    if paper.get('image_width') and paper.get('image_height'):
        attrs += f' width="{paper["image_width"]}" height="{paper["image_height"]}"'
    fallback = (f'<img src="{prefix}assets/publications/{esc(paper["image"])}"'
                f' alt="{esc(paper["image_alt"])}" decoding="async"{attrs}>')
    if preview and paper.get('preview_image'):
        # Prefer the compact WebP, with the selected image as fallback.
        return (f'<picture><source srcset="{prefix}assets/publications/{esc(paper["preview_image"])}"'
                f' type="image/webp">{fallback}</picture>')
    return fallback


def published_overview(papers):
    rows = []
    for p in papers:
        url = './' + p['id'] + '/'
        description = 'Abstract' if p.get('abstract') else 'Summary'
        links = [(description, url + '#abstract'), ('Links', url + '#links'), ('BibTeX', url + '#bibtex')]
        if p.get('pdf'):
            links.append((p.get('pdf_label', 'PDF'), url + '#pdf'))
        if p.get('video'):
            links.append(('Video', p['video']))
        resources = '\n'.join(f'                  <li><a href="{esc(href)}">{label}</a></li>' for label, href in links)
        rows.append(f'''          <li>
            <article class="publication-row" aria-labelledby="{p['id']}-title">
              <div class="publication-details">
                <p class="publication-authors">{authors(p)}</p>
                <h3 id="{p['id']}-title" class="publication-title"><a href="{url}">{esc(p['title'])}</a> <span class="publication-type">{esc(p['type'])}</span></h3>
                <p class="publication-citation">{citation(p)}</p>
                <ul class="publication-resources" aria-label="Resources for {esc(p['marker'])}">
{resources}
                </ul>
              </div>
              <div class="publication-media">
                <a href="{url}" aria-label="Read about {esc(p['marker'])}">{image(p, '../', preview=True)}</a>
              </div>
            </article>
          </li>''')
    return '''      <section id="published-papers" class="publication-group" aria-labelledby="published-papers-heading" tabindex="-1">
        <h2 id="published-papers-heading">Published Papers</h2>
        <!-- Generated from data/publications.json by tools/build_publications.py. -->
        <ol class="publication-list">
''' + '\n'.join(rows) + '''
        </ol>
      </section>'''


def private_workspace_url(paper):
    """Validate an optional GitHub workspace link without reading its contents."""
    url = paper.get('private_workspace_url')
    if not url:
        return None
    if not isinstance(url, str):
        raise ValueError('private_workspace_url must be a GitHub HTTPS URL.')
    parts = urlsplit(url)
    if (parts.scheme != 'https' or parts.netloc != 'github.com'
            or len([part for part in parts.path.split('/') if part]) < 2):
        raise ValueError('private_workspace_url must be a GitHub HTTPS repository URL.')
    return url


def has_public_review_page(paper):
    return bool(paper.get('demo')) and not paper.get('private_workspace_url')


def review_overview(papers):
    rows = []
    for p in papers:
        author_line = (authors(p) if p.get('authors') else 'Co-authors: ' + '; '.join(
            '<strong>Sen Li</strong>' if name == 'Sen Li' else esc(name) for name in p['co_authors']))
        corresponding = ('\n                <p>Corresponding author: '
                         + esc(p['corresponding_author']) + '</p>') if p.get('corresponding_author') else ''
        title = esc(p['title'])
        caption = ('\n                <figcaption class="publication-media-caption">'
                   + esc(p['image_caption']) + '</figcaption>') if p.get('image_caption') else ''
        preview = image(p, '../', preview=True)
        figure = f'<figure class="publication-media">{preview}{caption}</figure>'
        workspace_url = private_workspace_url(p)
        if workspace_url:
            url = esc(workspace_url)
            title = f'<a href="{url}">{title}</a>'
            label = f' aria-label="Open private GitHub workspace: {esc(p["title"])}"'
            if p.get('image'):
                figure = f'<a href="{url}"{label}>{figure}</a>'
            else:
                figure = f'<a class="publication-media publication-private-placeholder" href="{url}"{label}></a>'
        elif has_public_review_page(p):
            url = './' + p['id'] + '/'
            title = f'<a href="{url}">{title}</a>'
            figure = (f'<a href="{url}" aria-label="View project and video: {esc(p["title"])}">'
                      f'<figure class="publication-media">{preview}'
                      '<figcaption class="publication-media-caption">View project and video</figcaption></figure></a>')
        rows.append(f'''          <li>
            <article id="{p['id']}" class="publication-row" aria-labelledby="{p['id']}-title" tabindex="-1">
              <div class="publication-details">
                <p class="publication-authors">{author_line}</p>
                <h3 id="{p['id']}-title" class="publication-title">{title} <span class="publication-type review-status">Under Review</span></h3>
                <p class="publication-citation">Submitted to <cite>{esc(p['journal'])}</cite>.</p>{corresponding}
              </div>
              {figure}
            </article>
          </li>''')
    return '''      <section id="under-review" class="publication-group under-review" aria-labelledby="under-review-heading" tabindex="-1">
        <h2 id="under-review-heading">Under Review</h2>
        <!-- Generated from data/under-review.json by tools/build_publications.py. -->
        <ol class="publication-list">
''' + '\n'.join(rows) + '''
        </ol>
      </section>'''


def patent_overview(patents):
    rows = []
    for patent in patents:
        inventors = '、'.join('<strong>李森</strong>' if name == '李森' else esc(name)
                            for name in patent['inventors'])
        rows.append(f'''          <li>
            <article id="{esc(patent['id'])}" class="patent-entry" aria-labelledby="{esc(patent['id'])}-title" tabindex="-1" lang="zh-CN">
              <p class="publication-authors">发明人：{inventors}</p>
              <h3 id="{esc(patent['id'])}-title" class="publication-title">{esc(patent['title'])} <span class="publication-type">{esc(patent['type'])}</span> <span class="publication-type review-status">{esc(patent['status'])}</span></h3>
            </article>
          </li>''')
    return '''      <section id="patents" class="publication-group patents" aria-labelledby="patents-heading" tabindex="-1">
        <h2 id="patents-heading">Patents</h2>
        <!-- Generated from data/patents.json by tools/build_publications.py. -->
        <ol class="publication-list">
''' + '\n'.join(rows) + '''
        </ol>
      </section>'''


def project_month(value):
    year, month = value.split('-')
    return f'{year}年{int(month)}月'


def project_period(project):
    if not (project.get('start_date') and project.get('end_date')):
        return ''
    return project_month(project['start_date']) + '—' + project_month(project['end_date'])


def project_role(project):
    if project.get('principal_investigator'):
        return '主持：' + project['principal_investigator']
    return project['role']


def project_overview(projects):
    rows = []
    for project in projects:
        contribution = ('\n              <p>' + esc(project['contribution']) + '</p>'
                        if project.get('contribution') else '')
        rows.append(f'''          <li>
            <article id="{esc(project['id'])}" class="project-entry" aria-labelledby="{esc(project['id'])}-title" tabindex="-1" lang="zh-CN">
              <p class="project-program">{esc(project['program'])}</p>
              <h3 id="{esc(project['id'])}-title" class="publication-title">{esc(project['title'])} <span class="publication-type project-status">{esc(project['status'])}</span></h3>
              <p class="project-meta"><span>项目经费：{esc(str(project['funding_wan_cny']))}万元</span></p>
              <p>{esc(project_role(project))}</p>{contribution}
            </article>
          </li>''')
    return '''      <section id="projects" class="publication-group projects" aria-labelledby="projects-heading" tabindex="-1">
        <h2 id="projects-heading">Projects</h2>
        <p class="projects-intro" lang="zh-CN">近年主持及参与的纵向与横向科研项目。</p>
        <!-- Generated from data/projects.json by tools/build_publications.py. -->
        <ol class="publication-list">
''' + '\n'.join(rows) + '''
        </ol>
      </section>'''


def publication_overview(papers, reviews, patents, projects):
    groups = '\n'.join((
        review_overview(reviews),
        published_overview(papers),
        patent_overview(patents),
        project_overview(projects),
    ))
    groups = '\n'.join('  ' + line for line in groups.splitlines())
    return ('      <section id="publication" class="publications" aria-labelledby="publication-heading" tabindex="-1">\n'
            '        <h1 id="publication-heading">Publication</h1>\n'
            + '        ' + author_legend() + '\n'
            + groups + '\n      </section>')


READING_UPDATE = '<footer class="page-updated" lang="en" hidden>Last updated <time></time></footer>'


def reading_overview():
    return f'''      <div class="page-with-contents reading-layout">
        <nav id="reading-contents" class="page-contents" aria-label="Categories" hidden>
          <details>
            <summary>Categories</summary>
            <ul role="list"></ul>
          </details>
        </nav>
        <section class="publications reading-page" aria-labelledby="reading-heading">
          <h1 id="reading-heading">{READING_TITLE}</h1>
          <p class="reading-intro">{READING_DESCRIPTION}</p>
          <p class="reading-resource-links">
            <a href="dexterous-hands/" lang="zh-CN">机器人灵巧手发展综述</a>
            <a href="vitacleap/">ViTacLEAP</a>
            <a href="{JOURNAL_GUIDE_SLUG}/" lang="zh-CN">{JOURNAL_GUIDE_TITLE}</a>
          </p>
          <div id="reading-filter" class="reading-filter" hidden>
            <div id="reading-category-filter" class="reading-category-filter" hidden>
              <label for="reading-category">Filter by category</label>
              <select id="reading-category"><option value="">All categories</option></select>
            </div>
            <button id="reading-sort" class="reading-sort" type="button" aria-controls="reading-list" aria-label="Sort: Published. Switch to date added">Sort: Published</button>
          </div>
          <p id="reading-status" class="reading-empty" role="status" hidden></p>
          <div id="reading-list" hidden></div>
          <noscript><p>Enable JavaScript to view the reading notes.</p></noscript>
          {READING_UPDATE}
        </section>
      </div>'''


def reading_detail():
    return f'''      <div class="reading-detail-layout">
        <nav id="reading-outline" class="page-contents" aria-label="导读目录" lang="zh-CN" hidden>
          <details>
            <summary>导读目录</summary>
            <ul id="reading-outline-list" role="list"></ul>
          </details>
        </nav>
        <section class="publications reading-detail-page" aria-labelledby="reading-note-title">
          <h1 id="reading-note-title">Reading Note</h1>
          <p id="reading-status" class="reading-empty" role="status" hidden></p>
          <article id="reading-detail" hidden></article>
          <noscript><p>Enable JavaScript to view the reading note.</p></noscript>
          {READING_UPDATE}
        </section>
      </div>'''


def site_header(homepage, prefix, current):
    header = re.search(r'    <header\b.*?</header>', homepage, re.S).group()
    header = header.replace('href="./', f'href="{prefix}')
    header = header.replace('href="#', f'href="{prefix}#')
    header = header.replace('src="./assets/', f'src="{prefix}assets/')
    header = header.replace(f'class="nav-link is-current" href="{prefix}" aria-current="page"', f'class="nav-link" href="{prefix}"')
    header = header.replace(f'class="nav-link" href="{prefix}{current}"', f'class="nav-link is-current" href="{prefix}{current}" aria-current="page"')
    return header


def content_page(homepage, content, slug, title, description, source=None, back=None, *, indexable=True):
    prefix = '../' * (slug.count('/') + 1)
    is_course = slug.startswith('teaching/')
    is_publications = slug == 'publications'
    section = slug.split('/', 1)[0]
    compact = section in {'publications', 'team', 'teaching', 'news'}
    header = site_header(homepage, prefix, section + '/')
    back_path, back_label = back or (('teaching/', 'Teaching') if is_course else ('', 'Homepage'))
    source = source or slug
    language = 'zh-CN' if source in {VITACLEAP_SOURCE, JOURNAL_GUIDE_SLUG, 'dexterous-hands'} else 'en'
    skip_label = '跳到正文' if language == 'zh-CN' else 'Skip to content'
    source_extension = 'json' if slug in {READING_ROUTE, READING_DETAIL_ROUTE} else 'html'
    source_notice = '' if is_publications else f'      <!-- Page content is maintained in data/{esc(source)}.{source_extension}. -->\n'
    robots = '' if indexable else '\n    <meta name="robots" content="noindex">'
    html_class = ' class="compact-page"' if compact else ''
    course_assets = (f'\n    <link rel="stylesheet" href="{prefix}assets/course-syllabus.css?v=20261124-robotics-lecture-resources">'
                     if source == 'robotics-applications' else '')
    contents_class = ''
    if slug not in {READING_ROUTE, READING_DETAIL_ROUTE}:
        content = content.rstrip() + '\n      ' + update_footer(content, ROOT / slug / 'index.html')
    if slug == READING_DETAIL_ROUTE:
        contents_class = ' reading-detail-main'
        course_assets += f'\n    <link rel="stylesheet" href="{prefix}assets/page-contents.css?v={CONTENTS_VERSION}">'
    elif slug == READING_ROUTE:
        contents_class = ' contents-page reading-index-main'
        course_assets += (f'\n    <link rel="stylesheet" href="{prefix}assets/page-contents.css?v={CONTENTS_VERSION}">'
                          f'\n    <link rel="stylesheet" href="{prefix}assets/dexterous-hands.css?v=reading-resources">')
    elif source in CONTENTS_SOURCES:
        contents_class = ' contents-page'
        chinese_sources = {MOTOR_SELECTION_SLUG, CAR_RACE_SLUG, CNC_COMPETITION_SLUG, VITACLEAP_SOURCE,
                           JOURNAL_GUIDE_SLUG, 'dexterous-hands'}
        title_in_chinese = source in chinese_sources or slug.startswith(f'{PCB_COURSE_ROUTE}/')
        content = with_page_contents(content, '目录' if title_in_chinese else 'On this page')
        script_version = '20261217-projects' if source == CNC_COMPETITION_SLUG else CONTENTS_VERSION
        course_assets += (f'\n    <link rel="stylesheet" href="{prefix}assets/page-contents.css?v={CONTENTS_VERSION}">'
                          f'\n    <script src="{prefix}assets/page-contents.js?v={script_version}" defer></script>')
    lesson_assets = ''
    if slug == 'news':
        lesson_assets = f'\n    <script src="{prefix}assets/news-preview.js?v=20261227-news-preview-only" defer></script>'
    if source == CNC_COMPETITION_SLUG:
        lesson_assets = (f'\n    <link rel="stylesheet" href="{prefix}assets/cnc-reader.css?v=20261217-projects">'
                         f'\n    <script src="{prefix}assets/cnc-reader.js?v=20261217-projects" defer></script>')
    if source == 'dexterous-hands':
        lesson_assets = f'\n    <link rel="stylesheet" href="{prefix}assets/dexterous-hands-course.css?v=20261228-curriculum">'
    if source == MOTOR_SELECTION_SLUG:
        lesson_assets = (f'\n    <link rel="stylesheet" href="{prefix}assets/motor-selection.css?v={MOTOR_PURCHASE_VERSION}">'
                         f'\n    <script src="{prefix}assets/motor-selection.js?v={CONTENTS_VERSION}" defer></script>'
                         f'\n    <script type="module" src="{prefix}assets/motor-purchase.js?v={MOTOR_PURCHASE_VERSION}"></script>')
    if source == CONTROL_LECTURE_TEMPLATE:
        lesson_assets = (f'\n    <link rel="stylesheet" href="{prefix}assets/lecture-notes.css">'
                         f'\n    <script type="module" src="{prefix}assets/lecture-notes.mjs?v={LECTURE_NOTES_VERSION}"></script>')
    if slug in {READING_ROUTE, READING_DETAIL_ROUTE}:
        lesson_assets = f'\n    <script type="module" src="{prefix}assets/reading.js?v=20261228-page-updates"></script>'
    elif source == VITACLEAP_SOURCE:
        lesson_assets = f'\n    <link rel="stylesheet" href="{prefix}assets/vitacleap-manual.css?v=20261221-verification">'
    elif source == JOURNAL_GUIDE_SLUG:
        lesson_assets = f'\n    <link rel="stylesheet" href="{prefix}assets/journal-guide.css">'
    return f'''<!doctype html>
<html lang="{language}"{html_class}>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="description" content="{esc(description)}">{robots}
    <meta name="theme-color" content="#92316f">
    <title>{esc(title)} | SenseDex Lab</title>
    <link rel="icon" href="{prefix}assets/sensedex-mark-small.png" type="image/png">
    <link rel="apple-touch-icon" href="{prefix}assets/sensedex-mark-small.png">
    <link rel="stylesheet" href="{prefix}assets/styles.css?v=20261228-page-updates">{course_assets}{lesson_assets}
    <script src="{prefix}assets/main.js?v={NAV_SCRIPT_VERSION}" defer></script>
    <script type="module" src="{prefix}assets/page-updated.js?v=20261228"></script>
    <script src="{prefix}assets/visits.js" defer></script>
  </head>
  <body>
    <a class="skip-link" href="#main-content">{skip_label}</a>
{header}
    <main id="main-content" class="container main-content news-page{contents_class}">
      <a class="paper-back" href="{prefix}{back_path}">← {back_label}</a>
{source_notice}{content.rstrip()}
    </main>
  </body>
</html>
'''


def update_footer(body, output):
    """Keep the original edit day when only navigation or other pages change."""
    revision = sha256(body.strip().encode('utf-8')).hexdigest()[:16]
    previous = output.read_text(encoding='utf-8') if output.exists() else ''
    stamp = re.search(rf'data-revision="{revision}">Last updated <time datetime="([0-9-]+)"', previous)
    day = stamp[1] if stamp else datetime.now(timezone(timedelta(hours=8))).date().isoformat()
    return (f'<footer class="page-updated" lang="en" data-revision="{revision}">Last updated '
            f'<time datetime="{day}" title="{day}">{day}</time></footer>')


def update_handwritten_page(path, page, closing_tag):
    # Homepage and review are edited in place. Exclude their previous footer from the fingerprint.
    page = re.sub(r'(?m)^ +<footer class="page-updated" [^\n]+</footer>\n', '', page)
    before, end, after = page.rpartition(closing_tag)
    if not end:
        raise ValueError(f'Missing {closing_tag} in {path}')
    body = before.split('<main ', 1)[1].split('>', 1)[1]
    indent = ' ' * (len(end) - len(end.lstrip()) + 2)
    return before + indent + update_footer(body, path) + '\n' + end + after


def load_control_lectures():
    catalog_path = ROOT / 'data/automatic-control-lectures.json'
    catalog = json.loads(catalog_path.read_text(encoding='utf-8'))
    lectures = {}
    for lecture in catalog:
        number = lecture['number']
        deck_name = lecture['deck']
        if type(number) is not int or not 1 <= number <= 99 or number in lectures:
            raise ValueError(f'Invalid or duplicate control lecture number: {number}')
        if not re.fullmatch(r'[a-zA-Z0-9_-]+\.pptx', deck_name):
            raise ValueError(f'Invalid lecture deck filename: {deck_name}')
        slug = f'lecture-{number:02d}'
        assets = Path('assets/teaching/automatic-control') / slug
        manifest = json.loads((ROOT / assets / 'slides.json').read_text(encoding='utf-8'))
        if not isinstance(manifest, list) or not manifest or not all(isinstance(title, str) for title in manifest):
            raise ValueError(f'Invalid slide list for {slug}')
        for position, _ in enumerate(manifest, start=1):
            preview = ROOT / assets / 'slides' / f'slide-{position:02d}.webp'
            if not preview.is_file():
                raise FileNotFoundError(preview)
        digest = sha256()
        with (ROOT / assets / deck_name).open('rb') as deck:
            for chunk in iter(lambda: deck.read(1 << 20), b''):
                digest.update(chunk)
        lectures[number] = {
            **lecture,
            'slug': slug,
            'label': f"Lecture {number:02d}: {lecture['title']}",
            'deck_asset': (assets / deck_name).as_posix() + '?v=' + digest.hexdigest()[:12],
        }
    return [lectures[number] for number in sorted(lectures)]


def lecture_schedule(lectures):
    items = (
        f'            <li><a href="./{lecture["slug"]}/"><strong>{esc(lecture["label"])}</strong></a> '
        f'<span lang="zh-CN">· {esc(lecture["titleZh"])}</span></li>'
        for lecture in lectures
    )
    return '          <ul>\n' + '\n'.join(items) + '\n          </ul>'


def lecture_content(template, lecture):
    description = lecture.get('description')
    return template.substitute(
        slug=lecture['slug'],
        label=esc(lecture['label']),
        subtitle=esc(f"第 {lecture['number']} 讲 · {lecture['titleZh']}"),
        introduction=f'        <p>{esc(description)}</p>\n' if description else '',
        deck_href=esc('../../../' + lecture['deck_asset']),
        download_name=esc(f"Lecture {lecture['number']:02d} - {lecture['title']}.pptx"),
    )


def news_page(homepage, content):
    return content_page(homepage, content, 'news', 'News',
                        'News and updates from SenseDex Lab — Sensing and Dexterous Manipulation.')


def competitions_page(homepage, content):
    # Preserve existing bookmarks after moving competitions into Teaching.
    return '''<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="refresh" content="0; url=../teaching/#competitions">
    <link rel="canonical" href="https://www.sensedex.online/teaching/#competitions">
    <title>Student Competitions | Teaching | SenseDex Lab</title>
    <script>window.location.replace('../teaching/#competitions');</script>
  </head>
  <body>
    <p>Student competitions are now part of Teaching. <a href="../teaching/#competitions">View student competitions</a>.</p>
  </body>
</html>
'''



def pdf_section(p):
    if not p.get('pdf'):
        return ''
    pdf_url = '../../assets/publications/' + p['pdf']
    paper_name = esc(p['marker'])
    version_line = ''
    if p.get('article_in_press_pdf'):
        publisher_url = '../../assets/publications/' + esc(p['article_in_press_pdf'])
        version_line = ('          <p class="paper-note">Author preprint · '
                        f'<a href="{publisher_url}">Publisher’s article-in-press PDF</a></p>\n')
    return f'''        <section id="pdf" class="paper-section" aria-label="Read the {paper_name} paper" tabindex="-1">
{version_line}          <iframe class="paper-pdf-viewer" src="../../assets/pdfjs/web/viewer.html?profile={p['id']}&amp;file=../../publications/{esc(p['pdf'])}#zoom=auto" title="PDF: {esc(p['title'])}" loading="lazy"></iframe>
          <noscript><p><a href="{esc(pdf_url)}">Open the {paper_name} PDF</a></p></noscript>
        </section>
'''


def paper_document(homepage, paper_id, title, description, article, layout='paper-page'):
    header = site_header(homepage, '../../', 'publications/')
    return f'''<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="description" content="{esc(description)}">
    <meta name="theme-color" content="#92316f">
    <title>{esc(title)} | SenseDex Lab</title>
    <link rel="icon" href="../../assets/sensedex-mark-small.png" type="image/png">
    <link rel="apple-touch-icon" href="../../assets/sensedex-mark-small.png">
    <link rel="stylesheet" href="../../assets/styles.css?v=20261228-page-updates">
    <script src="../../assets/main.js?v={NAV_SCRIPT_VERSION}" defer></script>
    <script type="module" src="../../assets/page-updated.js?v=20261228"></script>
    <script src="../../assets/visits.js" defer></script>
  </head>
  <body>
    <a class="skip-link" href="#main-content">Skip to content</a>
{header}
    <main id="main-content" class="container {layout}">
      <a class="paper-back" href="../">← All publications</a>
      <article>
{article}      </article>
      <a class="paper-back paper-back-bottom" href="../">← All publications</a>
      {update_footer(article, ROOT / 'publications' / paper_id / 'index.html')}
    </main>
  </body>
</html>
'''


RESOURCE_ICONS = {
    'code': '<path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82A7.65 7.65 0 0 1 8 3.86c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/>',
    'doi': '<circle cx="8" cy="8" r="7"/><text x="8" y="10.5" text-anchor="middle" fill="white" font-family="Arial, sans-serif" font-size="7.5" font-weight="bold">doi</text>',
    'video': '<rect x="1" y="3" width="14" height="10" rx="3"/><path d="M7 5.5v5l4-2.5z" fill="white"/>',
    'link': '<g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="m6.5 5 2-2a3 3 0 0 1 4.2 4.2l-2 2M9.5 11l-2 2a3 3 0 0 1-4.2-4.2l2-2M5.5 10.5l5-5"/></g>',
}


def resource_section(p):
    resources = []
    code = p.get('code') or p.get('simulation_url')
    if code:
        resources.append(('code', code, code))
    if p.get('doi'):
        resources.append(('doi', 'doi:' + p['doi'], 'https://doi.org/' + p['doi']))
    elif p.get('paper'):
        resources.append(('link', 'Publisher’s article', p['paper']))
    if p.get('video') and not p.get('article_media'):
        resources.append(('video', 'Video on YouTube', p['video']))
    for resource in p.get('additional_links', []):
        resources.append(('link', resource['label'], resource['url']))
    if not resources:
        return ''
    rows = []
    for kind, label, url in resources:
        rows.append(f'''            <li>
              <a href="{esc(url)}">
                <svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 16 16" fill="currentColor">{RESOURCE_ICONS[kind]}</svg>
                <span>{esc(label)}</span>
              </a>
            </li>''')
    items = '\n'.join(rows)
    return f'''        <section id="links" class="paper-section" aria-labelledby="links-heading" tabindex="-1">
          <h2 id="links-heading">Links</h2>
          <ul class="article-resources">
{items}
          </ul>
        </section>
'''


def review_detail(p, homepage):
    demo = p['demo']
    prefix = '../../assets/publications/'
    video = prefix + esc(demo['file'])
    article = f'''        <header class="paper-heading">
          <p class="paper-eyebrow"><span class="publication-type review-status">Under Review</span></p>
          <h1>{esc(p['title'])}</h1>
          <p class="paper-authors">{authors(p)}</p>
          <p class="author-legend">* Corresponding author</p>
          <p class="paper-citation">Submitted to <cite>{esc(p['journal'])}</cite>.</p>
        </header>
        <section class="paper-section paper-demo" id="video" aria-labelledby="video-heading">
          <h2 id="video-heading">Video</h2>
          <video controls playsinline preload="none" poster="{prefix}{esc(demo['poster'])}" width="{demo['width']}" height="{demo['height']}" aria-label="{esc(demo['label'])}">
            <source src="{video}" type="video/mp4">
          </video>
        </section>
        <section class="paper-section" aria-labelledby="overview-heading">
          <h2 id="overview-heading">Project overview</h2>
          <p>{esc(p['summary'])}</p>
        </section>
{resource_section(p)}'''
    return paper_document(homepage, p['id'], p['title'], p['summary'], article)


def illustrated_detail(p, homepage):
    media = p['article_media']
    assets = '../../assets/publications/'
    abstract = p['abstract'] if isinstance(p['abstract'], str) else ' '.join(p['abstract'])
    article = f'''        <header class="paper-heading">
          <p class="paper-eyebrow">{p['year']} · {esc(p['type'])}</p>
          <h1>{esc(p['title'])}</h1>
        </header>
        <figure class="article-summary-figure">
          <img src="{assets}{esc(media['figure'])}" alt="{esc(media['figure_alt'])}" width="{media['figure_width']}" height="{media['figure_height']}" decoding="async">
        </figure>
        <div class="article-byline">
          <p>{authors(p)}. <a href="{esc(p['paper'])}">{citation(p)}</a></p>
          <p class="author-legend">* Corresponding author</p>
        </div>
        <figure id="video" class="article-video">
          <video width="{media['video_width']}" height="{media['video_height']}" controls playsinline controlslist="nodownload" preload="none" poster="{assets}{esc(media['poster'])}" aria-label="{esc(p['marker'])} supplementary video">
            <source src="{assets}{esc(media['video'])}" type="video/mp4">
          </video>
        </figure>
        <section id="abstract" class="paper-section" aria-labelledby="abstract-heading" tabindex="-1">
          <h2 id="abstract-heading">Abstract</h2>
          <p>{esc(abstract)}</p>
        </section>
{resource_section(p)}        <section id="bibtex" class="paper-section" aria-labelledby="bibtex-heading" tabindex="-1">
          <h2 id="bibtex-heading">BibTeX <small>(<a href="./citation.bib" download="{esc(p['id'])}.bib">Download</a>)</small></h2>
          <pre class="bibtex"><code>{esc(bibtex(p))}</code></pre>
        </section>
{pdf_section(p)}'''
    return paper_document(homepage, p['id'], p['marker'], p['summary'], article,
                          layout='paper-page illustrated-paper')


def detail(p, homepage):
    if p.get('article_media'):
        return illustrated_detail(p, homepage)
    section_name = 'Abstract' if p.get('abstract') else 'Summary'
    paragraphs = p.get('abstract') or [p['summary']]
    if isinstance(paragraphs, str):
        paragraphs = [paragraphs]
    paragraphs_html = '\n'.join('          <p>' + esc(text) + '</p>' for text in paragraphs)
    if not p.get('abstract'):
        paragraphs_html += '\n          <p class="paper-note">Full abstract to be added.</p>'
    article = f'''        <header class="paper-heading">
          <p class="paper-eyebrow">{p['year']} <span aria-hidden="true">·</span> {esc(p['type'])}</p>
          <h1>{esc(p['title'])}</h1>
          <p class="paper-authors">{authors(p)}</p>
          {author_legend()}
          <p class="paper-citation"><a href="{esc(p['paper'])}">{citation(p)}</a></p>
        </header>
        <figure class="paper-figure">
          {image(p, '../../', lazy=False)}
        </figure>
        <section id="abstract" class="paper-section" aria-labelledby="abstract-heading" tabindex="-1">
          <h2 id="abstract-heading">{section_name}</h2>
{paragraphs_html}
        </section>
{resource_section(p)}        <section id="bibtex" class="paper-section" aria-labelledby="bibtex-heading" tabindex="-1">
          <div class="paper-section-heading">
            <h2 id="bibtex-heading">BibTeX</h2>
            <a href="./citation.bib" download="{p['id']}.bib">Download .bib</a>
          </div>
          <pre class="bibtex"><code>{esc(bibtex(p))}</code></pre>
        </section>
{pdf_section(p)}'''
    return paper_document(homepage, p['id'], p['marker'], p['summary'], article, layout='paper-page publication-paper')


def main():
    papers = json.loads(DATA.read_text())
    reviews = json.loads((ROOT / 'data/under-review.json').read_text())
    patents = json.loads((ROOT / 'data/patents.json').read_text())
    projects = json.loads((ROOT / 'data/projects.json').read_text())
    # Preserve the curated display order in data/publications.json.
    ids = [p['id'] for p in papers + reviews + patents + projects]
    if len(ids) != len(set(ids)) or any(not re.fullmatch(r'[a-z0-9-]+', i) for i in ids):
        raise ValueError('Publication IDs must be unique lowercase URL slugs.')
    for paper in papers + reviews:
        for role in ('corresponding_authors', 'equal_contributors'):
            unknown = set(paper.get(role, [])) - set(paper.get('authors', []))
            if unknown:
                raise ValueError('Author role references unknown names: ' + ', '.join(sorted(unknown)))
        for key in ('image', 'pdf', 'article_in_press_pdf', 'preview_image', 'overview_image'):
            if paper.get(key) and not (ROOT / 'assets/publications' / paper[key]).is_file():
                raise FileNotFoundError(paper[key])
        if paper.get('article_media'):
            for key in ('figure', 'poster', 'video'):
                asset = ROOT / 'assets/publications' / paper['article_media'][key]
                if not asset.is_file():
                    raise FileNotFoundError(asset)
        if paper.get('demo'):
            for key in ('file', 'poster'):
                asset = ROOT / 'assets/publications' / paper['demo'][key]
                if not asset.is_file():
                    raise FileNotFoundError(asset)
    homepage_path = ROOT / 'index.html'
    homepage = homepage_path.read_text()
    publications = publication_overview(papers, reviews, patents, projects)
    publication_anchors = ' '.join(re.findall(r' id="([^"]+)"', publications))
    homepage, count = re.subn(
        r'data-publication-anchors="[^"]*"', f'data-publication-anchors="{esc(publication_anchors)}"',
        homepage, count=1)
    if count != 1:
        raise ValueError('Expected the publication anchor list on the homepage.')
    homepage = update_handwritten_page(homepage_path, homepage, '    </main>')
    homepage_path.write_text(homepage)
    review_path = ROOT / READING_ROUTE / 'dexterous-hands/index.html'
    review = review_path.read_text(encoding='utf-8')
    revised = update_handwritten_page(review_path, review, '        </article>')
    if revised != review:
        review_path.write_bytes(revised.encode('utf-8'))
    publications_folder = ROOT / 'publications'
    publications_folder.mkdir(exist_ok=True)
    (publications_folder / 'index.html').write_text(content_page(
        homepage, publications, 'publications', 'Publication',
        'Published papers, manuscripts under review, patents, and research projects from SenseDex Lab.'))
    news_content = (ROOT / 'data/news.html').read_text()
    news_folder = ROOT / 'news'
    news_folder.mkdir(exist_ok=True)
    (news_folder / 'index.html').write_text(news_page(homepage, news_content))
    aic_results_content = (ROOT / 'data' / f'{AIC_RESULTS_SLUG}.html').read_text()
    aic_results_folder = news_folder / AIC_RESULTS_SLUG
    aic_results_folder.mkdir(exist_ok=True)
    (aic_results_folder / 'index.html').write_text(content_page(
        homepage, aic_results_content, f'news/{AIC_RESULTS_SLUG}', AIC_RESULTS_TITLE,
        'The qualification, Phase 1, and final results for asMagicForce in Intrinsic’s 2026 AI for Industry Challenge.',
        source=AIC_RESULTS_SLUG, back=('news/#aic-qualification-2026', 'News')))
    news_content += '\n' + aic_results_content
    competitions_content = (ROOT / 'data/competitions.html').read_text()
    competitions_folder = ROOT / 'competitions'
    competitions_folder.mkdir(exist_ok=True)
    (competitions_folder / 'index.html').write_text(competitions_page(homepage, competitions_content))
    team_content = (ROOT / 'data/team.html').read_text()
    team_folder = ROOT / 'team'
    team_folder.mkdir(exist_ok=True)
    (team_folder / 'index.html').write_text(content_page(homepage, team_content, 'team', 'Team',
        'Meet the principal investigator, current students, collaborators, and alumni of SenseDex Lab.'))
    teaching_content = (ROOT / 'data/teaching.html').read_text()
    teaching_folder = ROOT / 'teaching'
    teaching_folder.mkdir(exist_ok=True)
    reading_section = '''      <section id="reading-resources" class="news teaching-reading" aria-labelledby="reading-resources-heading">
        <h2 id="reading-resources-heading"><a href="./reading/">Reading</a></h2>
      </section>'''
    (teaching_folder / 'index.html').write_text(content_page(
        homepage, '\n'.join((teaching_content, competitions_content, reading_section)), 'teaching', 'Teaching',
        'Courses and student competition mentorship at Shenzhen Polytechnic University.'))
    reading_folder = ROOT / READING_ROUTE
    reading_folder.mkdir(exist_ok=True)
    (reading_folder / 'index.html').write_text(content_page(
        homepage, reading_overview(), READING_ROUTE, READING_TITLE, READING_DESCRIPTION,
        source='reading', back=('teaching/#competitions', 'Teaching'), indexable=False))
    reading_detail_folder = ROOT / READING_DETAIL_ROUTE
    reading_detail_folder.mkdir(exist_ok=True)
    (reading_detail_folder / 'index.html').write_text(content_page(
        homepage, reading_detail(), READING_DETAIL_ROUTE, 'Reading Note',
        'Full reading notes and references from SenseDex Lab.',
        source='reading', back=(READING_ROUTE + '/', READING_TITLE), indexable=False))
    vitacleap_folder = ROOT / VITACLEAP_ROUTE
    vitacleap_folder.mkdir(exist_ok=True)
    vitacleap_content = (ROOT / 'data' / f'{VITACLEAP_SOURCE}.html').read_text(encoding='utf-8')
    (vitacleap_folder / 'index.html').write_text(content_page(
        homepage, vitacleap_content, VITACLEAP_ROUTE, 'ViTacLEAP · CM5 操作指南',
        'ViTacLEAP 的 CM5 开机验收、运动控制、摄像头检测、力预测与 SSH 操作指南。',
        source=VITACLEAP_SOURCE, back=(READING_ROUTE + '/', READING_TITLE), indexable=False), encoding='utf-8')
    journal_guide_folder = ROOT / JOURNAL_GUIDE_ROUTE
    journal_guide_folder.mkdir(exist_ok=True)
    journal_guide_content = (ROOT / 'data' / f'{JOURNAL_GUIDE_SLUG}.html').read_text(encoding='utf-8')
    (journal_guide_folder / 'index.html').write_text(content_page(
        homepage, journal_guide_content, JOURNAL_GUIDE_ROUTE, JOURNAL_GUIDE_TITLE,
        '按审稿范围比较机器人与自动化相关期刊，核对影响因子、审稿时间和开放获取费用，附官方投稿入口。',
        source=JOURNAL_GUIDE_SLUG, back=(READING_ROUTE + '/', READING_TITLE), indexable=False), encoding='utf-8')
    cnc_content = (ROOT / 'data' / f'{CNC_COMPETITION_SLUG}.html').read_text()
    cnc_folder = teaching_folder / CNC_COMPETITION_SLUG
    cnc_folder.mkdir(exist_ok=True)
    (cnc_folder / 'index.html').write_text(content_page(
        homepage, cnc_content, f'teaching/{CNC_COMPETITION_SLUG}', '2027 Vocational College Skills Competition',
        'CNC Machine Tool Assembly, Commissioning, and Retrofitting.',
        source=CNC_COMPETITION_SLUG, back=(f'teaching/#{CNC_COMPETITION_SLUG}', 'Teaching'),
        indexable=bool(cnc_content.strip())))
    car_race_content = (ROOT / 'data' / f'{CAR_RACE_SLUG}.html').read_text()
    car_race_folder = teaching_folder / CAR_RACE_SLUG
    car_race_folder.mkdir(exist_ok=True)
    (car_race_folder / 'index.html').write_text(content_page(
        homepage, car_race_content, f'teaching/{CAR_RACE_SLUG}', CAR_RACE_TITLE,
        'Rules, a wheel-legged robot design, and a six-week preparation plan for Dragon Gate Leap in the 22nd intelligent car race.',
        source=CAR_RACE_SLUG, back=(f'teaching/#{CAR_RACE_SLUG}', 'Teaching')))
    teaching_content += '\n' + cnc_content + '\n' + car_race_content
    control_lectures = load_control_lectures()
    for course_id, (title, title_zh) in COURSES.items():
        course_content = (ROOT / 'data' / (course_id + '.html')).read_text()
        if course_id == 'automatic-control':
            course_content = course_content.replace(
                '          <!-- automatic-control-lecture-schedule -->', lecture_schedule(control_lectures))
        course_folder = teaching_folder / course_id
        course_folder.mkdir(exist_ok=True)
        summary = {
            'dexterous-hands': f'《{title_zh}》大三课程建议大纲，涵盖手指机构、运动学、抓取控制、触觉感知、手内操作与遥操作，附综合项目和实验记录表。',
            'robotics-applications': 'Course introduction, instructor information, teaching schedule, and robot platform resources.',
            'automatic-control': 'Teaching schedule, lecture slides, and an interactive motor selection lesson.',
            'pcb-design': 'PCB mini labs on STM32 sensor acquisition, integrated motor drive and control, and USB expansion for Raspberry Pi.',
        }.get(course_id, 'Course details and materials will be added.')
        description = f'{title} at Shenzhen Polytechnic University. {summary}'
        teaching_content += '\n' + course_content
        course_page = course_folder / 'index.html'
        course_page.write_text(content_page(homepage, course_content,
            'teaching/' + course_id, title_zh if course_id == 'dexterous-hands' else title, description, source=course_id))
    lecture_template = Template((ROOT / 'data' / f'{CONTROL_LECTURE_TEMPLATE}.html').read_text(encoding='utf-8'))
    for lecture in control_lectures:
        route = f"{CONTROL_COURSE_ROUTE}/{lecture['slug']}"
        lecture_folder = ROOT / route
        lecture_folder.mkdir(parents=True, exist_ok=True)
        (lecture_folder / 'index.html').write_text(content_page(
            homepage, lecture_content(lecture_template, lecture), route, lecture['label'],
            lecture.get('description') or f"Slides and personal notes for {lecture['title']}.",
            source=CONTROL_LECTURE_TEMPLATE,
            back=(f'{CONTROL_COURSE_ROUTE}/#teaching-schedule', 'Principles of Automatic Control')))
    motor_selection_content = (ROOT / 'data' / f'{MOTOR_SELECTION_SLUG}.html').read_text()
    motor_selection_folder = ROOT / MOTOR_SELECTION_ROUTE
    motor_selection_folder.mkdir(parents=True, exist_ok=True)
    (motor_selection_folder / 'index.html').write_text(content_page(
        homepage, motor_selection_content, MOTOR_SELECTION_ROUTE, MOTOR_SELECTION_TITLE,
        '轮腿机器人电机选型教学笔记，含关节扭矩交互演示、轮速计算和电机规格对比。',
        source=MOTOR_SELECTION_SLUG, back=('teaching/automatic-control/#motor-selection-lesson', '自动控制原理')))
    teaching_content += '\n' + motor_selection_content
    for lab_id, (title, description, course_anchor) in PCB_PRACTICES.items():
        source = f'pcb-{lab_id}'
        lab_content = (ROOT / 'data' / (source + '.html')).read_text()
        route = f'{PCB_COURSE_ROUTE}/{lab_id}'
        lab_folder = ROOT / route
        lab_folder.mkdir(parents=True, exist_ok=True)
        (lab_folder / 'index.html').write_text(content_page(
            homepage, lab_content, route, title, description,
            source=source, back=(f'{PCB_COURSE_ROUTE}/#{course_anchor}', 'PCB Design')))
        teaching_content += '\n' + lab_content
    for paper in papers:
        folder = publications_folder / paper['id']
        folder.mkdir(parents=True, exist_ok=True)
        (folder / 'index.html').write_text(detail(paper, homepage))
        (folder / 'citation.bib').write_text(bibtex(paper))
    review_pages = [paper for paper in reviews if has_public_review_page(paper)]
    for paper in review_pages:
        folder = publications_folder / paper['id']
        folder.mkdir(parents=True, exist_ok=True)
        (folder / 'index.html').write_text(review_detail(paper, homepage))
    entries = search_index(papers, reviews, patents, projects, homepage, news_content, competitions_content, team_content, teaching_content, control_lectures)
    (ROOT / 'assets/search-index.json').write_text(
        json.dumps(entries, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'Generated Publication, Team, Teaching (including competitions), News, {len(COURSES)} course pages, a legacy competition redirect, {len(reviews)} under-review entries, {len(patents)} patent entries, {len(projects)} project entries, {len(papers) + len(review_pages)} detail pages, {len(papers)} BibTeX files, and {len(entries)} search records.')


if __name__ == '__main__':
    main()
