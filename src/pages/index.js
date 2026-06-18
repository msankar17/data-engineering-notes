import clsx from 'clsx';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import Layout from '@theme/Layout';
import Heading from '@theme/Heading';
import FeaturedWriting from '@site/src/components/FeaturedWriting';
import styles from './index.module.css';

const stats = [
  {number: '20+ years', label: 'Exploring the data engineering landscape'},
  {number: 'Published author', label: '"Data Wrangling on AWS" (Packt), plus deep dives on the AWS Big Data & Database blogs'},
  {number: 'AWS re:Invent co-presenter', label: 'Part of the team behind a real-time AI audio translator built for global teams'},
];

function HomepageHeader() {
  return (
    <header className={styles.heroBanner}>
      <div className="container">
        <div className={styles.heroInner}>
          <div className={styles.heroText}>
            <span className={styles.badge}>● Data Enthusiast · AI Focus</span>
            <Heading as="h1" className={styles.heroTitle}>
              Sankar Sundaram
            </Heading>
            <p className={styles.heroSubtitle}>
              I'm drawn to the full data engineering landscape &mdash; from
              how raw data is captured and moved, to how it's shaped, stored,
              governed, and ultimately put to work in AI. This site is where
              I think out loud about it.
            </p>
            <div className={styles.buttons}>
              <Link
                className={clsx('button button--lg', styles.primaryButton)}
                to="/docs/foundations/pipeline-overview">
                Explore the Data Engineering Notes
              </Link>
              <Link
                className={clsx(
                  'button button--outline button--lg',
                  styles.secondaryButton,
                )}
                to="https://www.linkedin.com/in/sankar-sundaram-2028103b/">
                Connect on LinkedIn
              </Link>
            </div>
          </div>
          <div className={styles.avatarWrap}>
            <img
              className={styles.avatar}
              src={useBaseUrl('/img/avatar.jpg')}
              alt="Sankar Sundaram"
            />
          </div>
        </div>
        <div className={styles.statsStrip}>
          {stats.map((s) => (
            <div key={s.label}>
              <div className={styles.statNumber}>{s.number}</div>
              <div className={styles.statLabel}>{s.label}</div>
            </div>
          ))}
        </div>
      </div>
    </header>
  );
}

export default function Home() {
  return (
    <Layout
      title="About"
      description="Sankar Sundaram — data enthusiast with an AI focus, exploring the data engineering landscape end to end. Author of Data Wrangling on AWS.">
      <HomepageHeader />
      <main>
        <section className={clsx('container margin-vert--lg', styles.aboutSection)}>
          <div className="row">
            <div className="col col--8 col--offset-2">
              <Heading as="h2">About me</Heading>
              <p>
                I'm a data enthusiast with a particular focus on AI &mdash;
                less interested in any single tool than in how an entire
                data platform fits together: ingestion, processing, storage,
                governance, and the analytics and AI layers that everything
                else exists to support. That curiosity is what this site is
                built around.
              </p>
              <p>
                That breadth comes from 20+ years leading strategic data
                pipeline, data quality, and analytics programs, including
                global teams spanning both onshore and offshore associates.
                Leading at that scale forced me to stay technical rather than
                purely managerial &mdash; I still get into the architecture
                and the details, and I've kept my hands-on skills current
                through the AWS Certified Solutions Architect and AWS
                Certified Data Analytics &ndash; Specialty certifications.
              </p>
              <p>
                That AI focus isn't just theoretical &mdash; at{' '}
                <strong>AWS re:Invent</strong>, I co-presented with my team a
                live translator app we designed and built that converts a
                speaker's audio into another language in real time, so
                globally distributed teams can collaborate without a
                language barrier slowing them down.
              </p>
              <p>
                I've also written about this work directly: I'm the author
                of <strong>Data Wrangling on AWS</strong>, and I've
                co-written deep technical walkthroughs on the official AWS
                Big Data and AWS Database blogs. You'll find them below.
              </p>
              <p>
                This site is where I keep organizing what I learn &mdash; a
                running knowledge base on data ingestion, processing,
                storage, governance, and the cloud platforms (AWS,
                Databricks, Snowflake, Azure) that data engineering teams
                build on, plus a blog for shorter, more current thinking. Use
                the <strong>Data Engineering Notes</strong> link above to
                browse it.
              </p>
            </div>
          </div>
        </section>
        <FeaturedWriting />
      </main>
    </Layout>
  );
}
